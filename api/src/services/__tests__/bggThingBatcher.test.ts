/**
 * BggThingBatcher coalesces concurrent per-id lookups into batched
 * `thing` requests (max 20 ids each) on top of the shared XML API client.
 */

import { BggThingBatcher } from '../bggThingBatcher';
import { BggApiAuthError, BggXmlItem, FetchThingsResult } from '../bggXmlApiClient';

function item(id: number): BggXmlItem {
  return { id: String(id), type: 'boardgame' };
}

function result(ids: number[], missing: number[] = []): FetchThingsResult {
  const items = new Map<number, BggXmlItem>();
  for (const id of ids) if (!missing.includes(id)) items.set(id, item(id));
  return { items, missingIds: ids.filter((i) => missing.includes(i)), bytes: 10 };
}

describe('BggThingBatcher', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('collects ids requested within the window into one request', async () => {
    const fetchThings = jest.fn(async (ids: number[]) => result(ids));
    const batcher = new BggThingBatcher({ fetchThings }, 250);

    const p = Promise.all([batcher.request(1), batcher.request(2), batcher.request(3)]);
    expect(fetchThings).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(250);
    const items = await p;

    expect(fetchThings).toHaveBeenCalledTimes(1);
    expect(fetchThings).toHaveBeenCalledWith([1, 2, 3]);
    expect(items.map((i) => i?.id)).toEqual(['1', '2', '3']);
  });

  it('splits more than 20 pending ids into requests of at most 20', async () => {
    const fetchThings = jest.fn(async (ids: number[]) => result(ids));
    const batcher = new BggThingBatcher({ fetchThings }, 250);

    const ids = Array.from({ length: 45 }, (_, i) => i + 1);
    const p = Promise.all(ids.map((id) => batcher.request(id)));
    await jest.advanceTimersByTimeAsync(250);
    await p;

    expect(fetchThings.mock.calls.map((c) => c[0].length)).toEqual([20, 20, 5]);
    expect(fetchThings.mock.calls.flatMap((c) => c[0])).toEqual(ids);
  });

  it('ids arriving while a request is in flight go into the next request, without a new window', async () => {
    let release!: () => void;
    const fetchThings = jest.fn(async (ids: number[]) => {
      if (fetchThings.mock.calls.length === 1) {
        await new Promise<void>((r) => (release = r));
      }
      return result(ids);
    });
    const batcher = new BggThingBatcher({ fetchThings }, 250);

    const first = batcher.request(1);
    await jest.advanceTimersByTimeAsync(250);
    expect(fetchThings).toHaveBeenCalledTimes(1);

    const later = [batcher.request(2), batcher.request(3)];
    release();
    await jest.advanceTimersByTimeAsync(0);
    await Promise.all([first, ...later]);

    expect(fetchThings).toHaveBeenCalledTimes(2);
    expect(fetchThings.mock.calls[1][0]).toEqual([2, 3]);
  });

  it('duplicate requests for the same id share one slot and one result', async () => {
    const fetchThings = jest.fn(async (ids: number[]) => result(ids));
    const batcher = new BggThingBatcher({ fetchThings }, 250);

    const p = Promise.all([batcher.request(7), batcher.request(7)]);
    await jest.advanceTimersByTimeAsync(250);
    const [a, b] = await p;

    expect(fetchThings).toHaveBeenCalledWith([7]);
    expect(a).toBe(b);
  });

  it('resolves null for ids missing from the response', async () => {
    const fetchThings = jest.fn(async (ids: number[]) => result(ids, [2]));
    const batcher = new BggThingBatcher({ fetchThings }, 250);

    const p = Promise.all([batcher.request(1), batcher.request(2)]);
    await jest.advanceTimersByTimeAsync(250);

    expect((await p).map((i) => i?.id ?? null)).toEqual(['1', null]);
  });

  it('rejects all waiters of a failed batch with the client error, and keeps working afterwards', async () => {
    const authError = new BggApiAuthError('BGG API rejected the request (HTTP 401) - BGG_API_TOKEN is invalid or expired', 401);
    const fetchThings = jest
      .fn()
      .mockRejectedValueOnce(authError)
      .mockImplementation(async (ids: number[]) => result(ids));
    const batcher = new BggThingBatcher({ fetchThings }, 250);

    const failed = Promise.all([batcher.request(1).catch((e) => e), batcher.request(2).catch((e) => e)]);
    await jest.advanceTimersByTimeAsync(250);
    expect(await failed).toEqual([authError, authError]);

    const ok = batcher.request(3);
    await jest.advanceTimersByTimeAsync(250);
    expect((await ok)?.id).toBe('3');
  });
});
