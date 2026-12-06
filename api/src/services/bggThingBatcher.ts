/**
 * BggThingBatcher - coalesces concurrent per-id `thing` lookups into
 * batched XML API requests (max 20 ids each).
 *
 * Thumbnails are requested on demand, often dozens at once when a list
 * page loads. With the shared 5 s request interval, one request per game
 * would queue for minutes, so lookups are batched:
 *
 *  1. The first request opens a short collection window (default 250 ms)
 *     to gather the burst a page load produces.
 *  2. A single drain loop then takes up to 20 pending ids per request and
 *     awaits the shared client (which applies pacing/backoff). Ids that
 *     arrive while a request is queued or in flight are picked up by the
 *     next iteration; no extra window is opened while draining.
 *  3. Each waiter gets its item, or null if BGG didn't return it. If a
 *     batch request fails, all waiters of that batch get the error.
 *
 * Requests still go through the one shared client queue, so they never
 * run in parallel with bulk enrichment or each other.
 */

import { BGG_THING_MAX_IDS, BggXmlApiClient, BggXmlItem } from './bggXmlApiClient';

type Waiter = { resolve: (item: BggXmlItem | null) => void; reject: (error: unknown) => void };

export class BggThingBatcher {
  private readonly pending = new Map<number, Waiter[]>();
  private draining = false;

  constructor(
    private readonly client: Pick<BggXmlApiClient, 'fetchThings'>,
    private readonly windowMs = 250,
  ) {}

  /** Resolve the XML item for one id (null when BGG has no such item). */
  request(bggId: number): Promise<BggXmlItem | null> {
    return new Promise((resolve, reject) => {
      const waiters = this.pending.get(bggId);
      if (waiters) {
        waiters.push({ resolve, reject });
      } else {
        this.pending.set(bggId, [{ resolve, reject }]);
      }
      if (!this.draining) {
        this.draining = true;
        setTimeout(() => void this.drain(), this.windowMs);
      }
    });
  }

  private async drain(): Promise<void> {
    try {
      while (this.pending.size > 0) {
        const ids = [...this.pending.keys()].slice(0, BGG_THING_MAX_IDS);
        const batch = ids.map((id) => [id, this.pending.get(id)!] as const);
        for (const id of ids) this.pending.delete(id);

        try {
          const { items } = await this.client.fetchThings(ids);
          for (const [id, waiters] of batch) {
            const item = items.get(id) ?? null;
            for (const w of waiters) w.resolve(item);
          }
        } catch (error) {
          for (const [, waiters] of batch) {
            for (const w of waiters) w.reject(error);
          }
        }
      }
    } finally {
      this.draining = false;
    }
  }
}
