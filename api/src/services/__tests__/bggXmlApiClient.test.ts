/**
 * Unit tests for the BGG XML API2 client: request validation, the shared
 * rate limiter, retry/backoff and fatal auth handling.
 *
 * Uses Jest modern fake timers (which also fake Date.now) so the limiter
 * spacing can be asserted without real waiting.
 */

import * as fs from 'fs';
import * as path from 'path';
import {
  BggXmlApiClient,
  BggApiAuthError,
  BggApiConfigError,
  BggApiError,
  BGG_THING_MAX_IDS,
} from '../bggXmlApiClient';

const FIXTURE = fs.readFileSync(
  path.join(__dirname, 'fixtures', 'bgg-thing-224517-13.xml'),
  'utf8',
);

type FetchMock = jest.Mock<Promise<Response>, [string, RequestInit?]>;

function xmlResponse(body: string, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: { 'content-type': 'text/xml; charset=utf-8', ...headers },
  });
}

function emptyItems(): Response {
  return xmlResponse(
    '<?xml version="1.0" encoding="utf-8"?><items termsofuse="https://boardgamegeek.com/xmlapi/termsofuse"></items>',
  );
}

function makeClient(fetchImpl: FetchMock, overrides: Partial<ConstructorParameters<typeof BggXmlApiClient>[0]> = {}) {
  return new BggXmlApiClient({
    token: 'test-token',
    minIntervalMs: 5000,
    maxAttempts: 4,
    baseBackoffMs: 10000,
    maxBackoffMs: 120000,
    fetchImpl: fetchImpl as unknown as typeof fetch,
    log: () => undefined,
    ...overrides,
  });
}

describe('BggXmlApiClient', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-01-01T00:00:00Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('request shape and parsing', () => {
    it('requests /thing with comma-separated ids, stats=1 and the bearer token', async () => {
      const fetchImpl: FetchMock = jest.fn().mockResolvedValue(xmlResponse(FIXTURE));
      const client = makeClient(fetchImpl);

      await client.fetchThings([224517, 13]);

      expect(fetchImpl).toHaveBeenCalledTimes(1);
      const [url, init] = fetchImpl.mock.calls[0];
      const parsed = new URL(url);
      expect(parsed.origin + parsed.pathname).toBe('https://boardgamegeek.com/xmlapi2/thing');
      expect(parsed.searchParams.get('id')).toBe('224517,13');
      expect(parsed.searchParams.get('stats')).toBe('1');
      expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer test-token');
    });

    it('returns parsed items keyed by numeric id, plus byte count', async () => {
      const fetchImpl: FetchMock = jest.fn().mockResolvedValue(xmlResponse(FIXTURE));
      const client = makeClient(fetchImpl);

      const result = await client.fetchThings([224517, 13]);

      expect([...result.items.keys()].sort((a, b) => a - b)).toEqual([13, 224517]);
      expect(result.missingIds).toEqual([]);
      expect(result.bytes).toBe(Buffer.byteLength(FIXTURE, 'utf8'));
      const brass = result.items.get(224517) as any;
      expect(brass.id).toBe('224517');
      expect(brass.type).toBe('boardgame');
      expect(Array.isArray(brass.name)).toBe(true);
      expect(Array.isArray(brass.link)).toBe(true);
    });

    it('decodes XML entities (incl. numeric &#10; newlines) in text and attributes', async () => {
      const xml =
        '<?xml version="1.0" encoding="utf-8"?><items termsofuse="x">' +
        '<item type="boardgame" id="5"><name type="primary" sortindex="1" value="Tigris &amp; Euphrates &#228;" />' +
        '<description>Line one&#10;&#10;Line two &amp;mdash; &#039;q&#039;</description></item></items>';
      const fetchImpl: FetchMock = jest.fn().mockResolvedValue(xmlResponse(xml));
      const client = makeClient(fetchImpl);

      const result = await client.fetchThings([5]);
      const item = result.items.get(5) as any;

      expect(item.name[0].value).toBe('Tigris & Euphrates ä');
      // XML-level decoding only: BGG double-escapes HTML entities in
      // descriptions, so one level (&mdash;) remains for the mapper.
      expect(item.description).toBe("Line one\n\nLine two &mdash; 'q'");
    });

    it('reports requested ids that are missing from the response', async () => {
      const fetchImpl: FetchMock = jest.fn().mockResolvedValue(xmlResponse(FIXTURE));
      const client = makeClient(fetchImpl);

      const result = await client.fetchThings([224517, 13, 999999999]);

      expect(result.missingIds).toEqual([999999999]);
      expect(result.items.has(999999999)).toBe(false);
    });

    it('handles an empty <items> response (all ids missing)', async () => {
      const fetchImpl: FetchMock = jest.fn().mockResolvedValue(emptyItems());
      const client = makeClient(fetchImpl);

      const result = await client.fetchThings([1, 2]);

      expect(result.items.size).toBe(0);
      expect(result.missingIds).toEqual([1, 2]);
    });

    it('throws a non-retryable BggApiError for an <error> document', async () => {
      const fetchImpl: FetchMock = jest
        .fn()
        .mockResolvedValue(xmlResponse('<?xml version="1.0"?><error><message>Bad request</message></error>'));
      const client = makeClient(fetchImpl);

      await expect(client.fetchThings([1])).rejects.toThrow(BggApiError);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    });
  });

  describe('input validation', () => {
    it(`accepts up to ${BGG_THING_MAX_IDS} ids`, async () => {
      expect(BGG_THING_MAX_IDS).toBe(20);
      const fetchImpl: FetchMock = jest.fn().mockResolvedValue(emptyItems());
      const client = makeClient(fetchImpl);
      const ids = Array.from({ length: 20 }, (_, i) => i + 1);

      await client.fetchThings(ids);

      expect(new URL(fetchImpl.mock.calls[0][0]).searchParams.get('id')!.split(',')).toHaveLength(20);
    });

    it.each([
      ['more than 20 ids', Array.from({ length: 21 }, (_, i) => i + 1)],
      ['no ids', []],
      ['a non-positive id', [1, 0]],
      ['a non-integer id', [1.5]],
    ])('rejects %s without calling BGG', async (_label, ids) => {
      const fetchImpl: FetchMock = jest.fn();
      const client = makeClient(fetchImpl);

      await expect(client.fetchThings(ids as number[])).rejects.toThrow(RangeError);
      expect(fetchImpl).not.toHaveBeenCalled();
    });

    it('throws BggApiConfigError when no token is configured', async () => {
      const fetchImpl: FetchMock = jest.fn();
      const client = makeClient(fetchImpl, { token: '' });

      expect(client.isConfigured()).toBe(false);
      await expect(client.fetchThings([1])).rejects.toThrow(BggApiConfigError);
      expect(fetchImpl).not.toHaveBeenCalled();
    });

    it.each([
      ['zero', 0],
      ['negative', -1],
      ['NaN', Number.NaN],
    ])('rejects a %s minimum interval at construction', (_label, minIntervalMs) => {
      expect(() => makeClient(jest.fn(), { minIntervalMs })).toThrow(RangeError);
    });
  });

  describe('rate limiter', () => {
    it('spaces request starts by at least minIntervalMs, even for concurrent callers', async () => {
      const starts: number[] = [];
      const fetchImpl: FetchMock = jest.fn().mockImplementation(async () => {
        starts.push(Date.now());
        return emptyItems();
      });
      const client = makeClient(fetchImpl);

      const all = Promise.all([
        client.fetchThings([1]),
        client.fetchThings([2]),
        client.fetchThings([3]),
      ]);
      await jest.advanceTimersByTimeAsync(20000);
      await all;

      expect(starts).toHaveLength(3);
      expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(5000);
      expect(starts[2] - starts[1]).toBeGreaterThanOrEqual(5000);
    });

    it('does not start the next request before the previous one finishes', async () => {
      let inFlight = 0;
      let maxInFlight = 0;
      const fetchImpl: FetchMock = jest.fn().mockImplementation(async () => {
        inFlight++;
        maxInFlight = Math.max(maxInFlight, inFlight);
        // Slow response: longer than the interval
        await new Promise((r) => setTimeout(r, 8000));
        inFlight--;
        return emptyItems();
      });
      const client = makeClient(fetchImpl);

      const all = Promise.all([client.fetchThings([1]), client.fetchThings([2])]);
      await jest.advanceTimersByTimeAsync(30000);
      await all;

      expect(maxInFlight).toBe(1);
    });

    it('lets the first request go immediately', async () => {
      const fetchImpl: FetchMock = jest.fn().mockResolvedValue(emptyItems());
      const client = makeClient(fetchImpl);

      const p = client.fetchThings([1]);
      await jest.advanceTimersByTimeAsync(0);

      expect(fetchImpl).toHaveBeenCalledTimes(1);
      await p;
    });

    it('a failed request does not jam the queue for later callers', async () => {
      const fetchImpl: FetchMock = jest
        .fn()
        .mockResolvedValueOnce(xmlResponse('<error><message>nope</message></error>'))
        .mockResolvedValueOnce(emptyItems());
      const client = makeClient(fetchImpl);

      const first = client.fetchThings([1]).catch((e) => e);
      const second = client.fetchThings([2]);
      await jest.advanceTimersByTimeAsync(10000);

      expect(await first).toBeInstanceOf(BggApiError);
      await expect(second).resolves.toEqual(expect.objectContaining({ missingIds: [2] }));
    });
  });

  describe('retries', () => {
    it.each([429, 500, 502, 503, 504])('retries HTTP %i with exponential backoff', async (status) => {
      const starts: number[] = [];
      const fetchImpl: FetchMock = jest.fn().mockImplementation(async () => {
        starts.push(Date.now());
        return starts.length < 3 ? xmlResponse('busy', status) : emptyItems();
      });
      const client = makeClient(fetchImpl);

      const p = client.fetchThings([1]);
      await jest.advanceTimersByTimeAsync(60000);
      await p;

      expect(fetchImpl).toHaveBeenCalledTimes(3);
      expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(10000); // base backoff
      expect(starts[2] - starts[1]).toBeGreaterThanOrEqual(20000); // doubled
    });

    it('honours a Retry-After header given in seconds', async () => {
      const starts: number[] = [];
      const fetchImpl: FetchMock = jest.fn().mockImplementation(async () => {
        starts.push(Date.now());
        return starts.length === 1 ? xmlResponse('slow down', 429, { 'retry-after': '42' }) : emptyItems();
      });
      const client = makeClient(fetchImpl);

      const p = client.fetchThings([1]);
      await jest.advanceTimersByTimeAsync(41000);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      await jest.advanceTimersByTimeAsync(2000);
      await p;

      expect(fetchImpl).toHaveBeenCalledTimes(2);
      expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(42000);
    });

    it('honours a Retry-After header given as an HTTP date', async () => {
      const starts: number[] = [];
      const fetchImpl: FetchMock = jest.fn().mockImplementation(async () => {
        starts.push(Date.now());
        if (starts.length === 1) {
          const at = new Date(Date.now() + 30000).toUTCString();
          return xmlResponse('slow down', 503, { 'retry-after': at });
        }
        return emptyItems();
      });
      const client = makeClient(fetchImpl);

      const p = client.fetchThings([1]);
      await jest.advanceTimersByTimeAsync(60000);
      await p;

      expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(29000);
    });

    it('applies the backoff globally: other callers also wait', async () => {
      const calls: Array<{ id: string; at: number }> = [];
      const fetchImpl: FetchMock = jest.fn().mockImplementation(async (url: string) => {
        const id = new URL(url).searchParams.get('id')!;
        calls.push({ id, at: Date.now() });
        return calls.length === 1 ? xmlResponse('busy', 429, { 'retry-after': '60' }) : emptyItems();
      });
      const client = makeClient(fetchImpl);

      const a = client.fetchThings([1]);
      await jest.advanceTimersByTimeAsync(0);
      const b = client.fetchThings([2]);
      await jest.advanceTimersByTimeAsync(120000);
      await Promise.all([a, b]);

      expect(calls[0].id).toBe('1');
      for (const c of calls.slice(1)) {
        expect(c.at - calls[0].at).toBeGreaterThanOrEqual(60000);
      }
    });

    it('retries network errors', async () => {
      const fetchImpl: FetchMock = jest
        .fn()
        .mockRejectedValueOnce(new TypeError('fetch failed'))
        .mockResolvedValueOnce(emptyItems());
      const client = makeClient(fetchImpl);

      const p = client.fetchThings([1]);
      await jest.advanceTimersByTimeAsync(20000);
      await p;

      expect(fetchImpl).toHaveBeenCalledTimes(2);
    });

    it('gives up after maxAttempts with a retryable BggApiError', async () => {
      const fetchImpl: FetchMock = jest.fn().mockImplementation(async () => xmlResponse('busy', 503));
      const client = makeClient(fetchImpl, { maxAttempts: 3 });

      const p = client.fetchThings([1]).catch((e) => e);
      await jest.advanceTimersByTimeAsync(600000);
      const err = await p;

      expect(fetchImpl).toHaveBeenCalledTimes(3);
      expect(err).toBeInstanceOf(BggApiError);
      expect(err.retryable).toBe(true);
      expect(err.status).toBe(503);
    });

    it('does not retry other 4xx errors', async () => {
      const fetchImpl: FetchMock = jest.fn().mockResolvedValue(xmlResponse('bad', 400));
      const client = makeClient(fetchImpl);

      const err = await client.fetchThings([1]).catch((e) => e);

      expect(fetchImpl).toHaveBeenCalledTimes(1);
      expect(err).toBeInstanceOf(BggApiError);
      expect(err.retryable).toBe(false);
    });
  });

  describe('fatal auth errors', () => {
    it.each([401, 403])('HTTP %i throws BggApiAuthError without retry', async (status) => {
      const fetchImpl: FetchMock = jest
        .fn()
        .mockResolvedValue(new Response('Unauthorized', { status, headers: { 'content-type': 'text/plain' } }));
      const client = makeClient(fetchImpl);

      const err = await client.fetchThings([1]).catch((e) => e);

      expect(fetchImpl).toHaveBeenCalledTimes(1);
      expect(err).toBeInstanceOf(BggApiAuthError);
      expect(err.status).toBe(status);
      expect(err.message).toMatch(/token/i);
      expect(err.message).not.toContain('test-token');
    });

    it('a Cloudflare challenge header is fatal even with another status', async () => {
      const fetchImpl: FetchMock = jest
        .fn()
        .mockResolvedValue(xmlResponse('<html>challenge</html>', 503, { 'cf-mitigated': 'challenge' }));
      const client = makeClient(fetchImpl);

      const err = await client.fetchThings([1]).catch((e) => e);

      expect(fetchImpl).toHaveBeenCalledTimes(1);
      expect(err).toBeInstanceOf(BggApiAuthError);
      expect(err.message).toMatch(/challenge/i);
    });
  });
});
