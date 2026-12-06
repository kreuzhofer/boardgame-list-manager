/**
 * BggXmlApiClient - the single gateway to the official BoardGameGeek XML API2.
 *
 * BGG asks API consumers to keep to roughly one request every 5 seconds,
 * to batch `thing` lookups (max 20 ids per request) and to back off when
 * throttled (HTTP 429, sometimes 500/503, optionally with Retry-After).
 *
 * All BGG traffic must go through the module-level singleton
 * `bggXmlApiClient` so every caller (bulk enrichment, on-demand single
 * enrichment, thumbnails) shares ONE serialized queue:
 *
 *  - Requests run strictly one at a time.
 *  - Consecutive request starts are at least `minIntervalMs` apart.
 *  - When BGG throttles, the backoff delay is applied globally (a
 *    "not before" timestamp), so other callers wait too; the retry is
 *    queued like any other request.
 *  - 401/403 and Cloudflare challenges are fatal (BggApiAuthError):
 *    retrying cannot fix a bad token.
 *
 * The token is never logged.
 */

import { XMLParser } from 'fast-xml-parser';
import { decodeXML } from 'entities';
import { config } from '../config';

export const BGG_THING_MAX_IDS = 20;
const BGG_XML_API_BASE = 'https://boardgamegeek.com/xmlapi2';
const REQUEST_TIMEOUT_MS = 30000;
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

/** BGG_API_TOKEN is not configured; no request can be made. */
export class BggApiConfigError extends Error {
  constructor(message = 'BGG_API_TOKEN is not configured - BGG XML API requests are disabled') {
    super(message);
    this.name = 'BggApiConfigError';
  }
}

/** Token rejected (401/403) or Cloudflare challenge. Never retried. */
export class BggApiAuthError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'BggApiAuthError';
  }
}

/** Any other BGG API failure. `retryable` says whether retries were the cause of giving up. */
export class BggApiError extends Error {
  constructor(message: string, readonly status: number | undefined, readonly retryable: boolean) {
    super(message);
    this.name = 'BggApiError';
  }
}

/** The requested id was not in BGG's `thing` response (deleted / unknown id). */
export class BggItemNotFoundError extends Error {
  constructor(readonly bggId: number) {
    super(`BGG returned no item for id ${bggId}`);
    this.name = 'BggItemNotFoundError';
  }
}

/**
 * One parsed `<item>` from a `thing` response. Attributes are plain
 * keys (no prefix), all values are strings with XML entities decoded;
 * `name` and `link` are always arrays. Stored as-is in `raw_xml_item`.
 */
export type BggXmlItem = Record<string, unknown> & {
  id: string;
  type?: string;
  name?: Array<{ type?: string; value?: string }>;
  link?: Array<{ type?: string; id?: string; value?: string }>;
};

export interface FetchThingsResult {
  items: Map<number, BggXmlItem>;
  missingIds: number[];
  /** Response body size in bytes (successful attempt only). */
  bytes: number;
}

export interface BggXmlApiClientOptions {
  token: string | undefined;
  minIntervalMs: number;
  maxAttempts?: number;
  baseBackoffMs?: number;
  maxBackoffMs?: number;
  fetchImpl?: typeof fetch;
  baseUrl?: string;
  log?: (message: string) => void;
}

const ARRAY_PATHS = new Set(['items.item', 'items.item.name', 'items.item.link']);

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '',
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  // fast-xml-parser's built-in entity handling skips numeric character
  // references (&#10;, &#039;) unless the deprecated htmlEntities mode
  // is on. Decode exactly the XML level ourselves instead.
  processEntities: false,
  tagValueProcessor: (_name, value) => decodeXML(value),
  attributeValueProcessor: (_name, value) => decodeXML(value),
  isArray: (_name, jPath) => ARRAY_PATHS.has(String(jPath)),
});

export class BggXmlApiClient {
  private readonly token: string;
  private readonly minIntervalMs: number;
  private readonly maxAttempts: number;
  private readonly baseBackoffMs: number;
  private readonly maxBackoffMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string;
  private readonly log: (message: string) => void;

  /** Tail of the serialized request chain. */
  private queue: Promise<void> = Promise.resolve();
  private lastStartAt = Number.NEGATIVE_INFINITY;
  /** Global backoff: no request may start before this timestamp. */
  private notBefore = 0;

  constructor(options: BggXmlApiClientOptions) {
    if (!Number.isFinite(options.minIntervalMs) || options.minIntervalMs <= 0) {
      throw new RangeError(`BGG API minIntervalMs must be a positive number, got ${options.minIntervalMs}`);
    }
    this.token = options.token ?? '';
    this.minIntervalMs = options.minIntervalMs;
    this.maxAttempts = options.maxAttempts ?? 4;
    this.baseBackoffMs = options.baseBackoffMs ?? 10000;
    this.maxBackoffMs = options.maxBackoffMs ?? 120000;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.baseUrl = options.baseUrl ?? BGG_XML_API_BASE;
    this.log = options.log ?? ((m) => console.log(m));
  }

  isConfigured(): boolean {
    return this.token.length > 0;
  }

  /**
   * Fetch 1..20 things (with stats) in one request through the shared queue.
   */
  async fetchThings(ids: number[]): Promise<FetchThingsResult> {
    const unique = [...new Set(ids)];
    if (unique.length === 0 || unique.length > BGG_THING_MAX_IDS) {
      throw new RangeError(`fetchThings expects 1-${BGG_THING_MAX_IDS} ids, got ${unique.length}`);
    }
    for (const id of unique) {
      if (!Number.isInteger(id) || id <= 0) {
        throw new RangeError(`Invalid BGG id: ${id}`);
      }
    }
    if (!this.isConfigured()) {
      throw new BggApiConfigError();
    }

    const url = `${this.baseUrl}/thing?id=${unique.join(',')}&stats=1`;

    for (let attempt = 1; ; attempt++) {
      const outcome = await this.schedule(async () => {
        const result = await this.request(url, unique.length, attempt);
        if (result.kind === 'retry' && attempt < this.maxAttempts) {
          // Set the global backoff while still holding the queue slot, so
          // the next queued caller already sees it.
          const backoff = Math.min(this.baseBackoffMs * 2 ** (attempt - 1), this.maxBackoffMs);
          const delay = result.retryAfterMs ?? backoff;
          this.notBefore = Math.max(this.notBefore, Date.now() + delay);
          this.log(
            `[BggXmlApi] ${result.reason} - retry ${attempt + 1}/${this.maxAttempts} in ${Math.round(delay / 1000)}s` +
              (result.retryAfterMs !== undefined ? ' (Retry-After)' : ''),
          );
        }
        return result;
      });
      if (outcome.kind === 'ok') {
        const items = parseThingResponse(outcome.body);
        const missingIds = unique.filter((id) => !items.has(id));
        return { items, missingIds, bytes: outcome.bytes };
      }
      if (attempt >= this.maxAttempts) {
        throw new BggApiError(
          `BGG API request failed after ${attempt} attempts: ${outcome.reason}`,
          outcome.status,
          true,
        );
      }
    }
  }

  /** Run `fn` once the queue is free and the interval/backoff has elapsed. */
  private schedule<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(async () => {
      const earliest = Math.max(this.lastStartAt + this.minIntervalMs, this.notBefore);
      const wait = earliest - Date.now();
      if (wait > 0) {
        await new Promise((resolve) => setTimeout(resolve, wait));
      }
      this.lastStartAt = Date.now();
      return fn();
    });
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async request(
    url: string,
    idCount: number,
    attempt: number,
  ): Promise<
    | { kind: 'ok'; body: string; bytes: number }
    | { kind: 'retry'; reason: string; status?: number; retryAfterMs?: number }
  > {
    this.log(`[BggXmlApi] GET thing (${idCount} id${idCount === 1 ? '' : 's'}, attempt ${attempt})`);

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        headers: {
          Authorization: `Bearer ${this.token}`,
          Accept: 'application/xml, text/xml',
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      return { kind: 'retry', reason: `network error: ${(error as Error).message}` };
    }

    if (response.headers.get('cf-mitigated') === 'challenge') {
      throw new BggApiAuthError(
        `BGG API request blocked by a Cloudflare challenge (HTTP ${response.status})`,
        response.status,
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new BggApiAuthError(
        `BGG API rejected the request (HTTP ${response.status}) - BGG_API_TOKEN is invalid or expired`,
        response.status,
      );
    }
    if (RETRYABLE_STATUSES.has(response.status)) {
      return {
        kind: 'retry',
        reason: `HTTP ${response.status}`,
        status: response.status,
        retryAfterMs: parseRetryAfter(response.headers.get('retry-after')),
      };
    }
    if (!response.ok) {
      throw new BggApiError(`BGG API returned HTTP ${response.status}`, response.status, false);
    }

    const body = await response.text();
    return { kind: 'ok', body, bytes: Buffer.byteLength(body, 'utf8') };
  }
}

/**
 * Parse a `thing` response body into items keyed by numeric id.
 * Throws BggApiError for <error> documents and unexpected shapes.
 */
export function parseThingResponse(body: string): Map<number, BggXmlItem> {
  let doc: any;
  try {
    doc = xmlParser.parse(body);
  } catch (error) {
    throw new BggApiError(`Unparseable BGG API response: ${(error as Error).message}`, 200, false);
  }
  if (doc?.error) {
    const msg = typeof doc.error === 'object' ? doc.error.message : doc.error;
    throw new BggApiError(`BGG API error: ${msg ?? 'unknown'}`, 200, false);
  }
  if (doc?.items === undefined) {
    throw new BggApiError('Unexpected BGG API response: no <items> root', 200, false);
  }
  const map = new Map<number, BggXmlItem>();
  const items: unknown = typeof doc.items === 'object' ? doc.items.item : undefined;
  if (Array.isArray(items)) {
    for (const item of items as BggXmlItem[]) {
      const id = Number(item?.id);
      if (Number.isInteger(id) && id > 0) map.set(id, item);
    }
  }
  return map;
}

/** Retry-After as delta-seconds or HTTP date → milliseconds (undefined if absent/garbage). */
function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return parseInt(trimmed, 10) * 1000;
  const at = Date.parse(trimmed);
  if (Number.isNaN(at)) return undefined;
  return Math.max(0, at - Date.now());
}

export const bggXmlApiClient = new BggXmlApiClient({
  token: config.bggApi.token,
  minIntervalMs: config.bggApi.minIntervalMs,
});
