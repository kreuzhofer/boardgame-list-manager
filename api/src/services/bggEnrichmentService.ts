/**
 * BggEnrichmentService - enriches BGG game data via the official BGG XML API2.
 *
 * All BGG traffic goes through the shared `bggXmlApiClient` singleton,
 * which owns pacing (min interval between requests), retries/backoff and
 * fatal auth detection. This service only batches ids (max 20 per
 * `thing` request) and persists the results.
 *
 * Requirements: 4.1-4.5, 5.5, 6.1-6.5, 6a.1-6a.4, 6b.1-6b.6, 6c.1-6c.5, 7.1-7.5
 */

import { prisma } from '../lib/prisma';
import { bggCache } from './bggCache';
import { adminSseManager } from './adminSse.service';
import {
  bggXmlApiClient,
  BggXmlApiClient,
  BggXmlItem,
  BggApiAuthError,
  BggApiConfigError,
  BggItemNotFoundError,
  BGG_THING_MAX_IDS,
} from './bggXmlApiClient';
import { mapXmlItemToEnrichment } from './bggXmlMapper';

/** The part of the XML API client this service depends on (injectable for tests). */
export type BggThingFetcher = Pick<BggXmlApiClient, 'fetchThings' | 'isConfigured'>;

export interface EnrichmentData {
  alternateNames: Array<{ name: string; language?: string }>;
  primaryName: string;
  description: string;
  shortDescription: string;
  slug: string;
  designers: string[];
  artists: string[];
  publishers: string[];
  categories: string[];
  mechanics: string[];
  /** Game-stat fields (`<minplayers value>` etc. in the XML API, string
   *  fields in the legacy geekitemPreload). Parsed to positive integers;
   *  undefined when absent or unparseable. `playingtime` is not
   *  captured — display-side derives the time range from min/max. */
  minPlayers?: number;
  maxPlayers?: number;
  minPlaytime?: number;
  maxPlaytime?: number;
}

export interface BulkEnrichmentStatus {
  running: boolean;
  processed: number;
  total: number;
  skipped: number;
  errors: number;
  bytesTransferred: number;
  etaSeconds: number | null;
  startedAt?: Date;
  completedAt?: Date;
  stopReason?: string;
}

class BggEnrichmentService {
  private bulkStatus: BulkEnrichmentStatus = {
    running: false,
    processed: 0,
    total: 0,
    skipped: 0,
    errors: 0,
    bytesTransferred: 0,
    etaSeconds: null,
  };

  private stopRequested: boolean = false;

  /** Batch-based progress of the running BGG bulk run (drives the ETA). */
  private batchProgress: { done: number; total: number } | null = null;

  // Consecutive failed units (whole batches or per-row DB/mapping
  // failures) before the bulk run gives up.
  private static readonly MAX_CONSECUTIVE_ERRORS = 10;

  constructor(private readonly client: BggThingFetcher = bggXmlApiClient) {}


  /**
   * Start bulk enrichment process (returns immediately).
   *
   * @param options.force          - Reset `scraping_done` to false on the
   *                                 target set BEFORE the loop runs, so all
   *                                 games (or referenced ones) get re-fetched
   *                                 from BGG. Idempotent under server crash:
   *                                 the DB always reflects which rows are
   *                                 still pending; resume by clicking the
   *                                 normal (no-force) button.
   * @param options.onlyReferenced - Restrict the target set to BggGames
   *                                 referenced by any per-event Game row.
   * @param options.source         - 'bgg' (default) hits the BGG XML API;
   *                                 'cache' re-runs the mapper/extractor
   *                                 against stored raw blobs (no network).
   *
   * Throws BggApiConfigError for a 'bgg' run when BGG_API_TOKEN is not
   * configured (checked before any DB change).
   *
   * Requirement 6a.1: Start background process, return 202
   */
  async startBulkEnrichment(
    options: {
      force?: boolean;
      onlyReferenced?: boolean;
      source?: 'bgg' | 'cache';
    } = {},
  ): Promise<{ started: boolean; message: string }> {
    if (this.bulkStatus.running) {
      return { started: false, message: 'Bulk enrichment already in progress' };
    }

    const source = options.source ?? 'bgg';

    if (source === 'bgg' && !this.client.isConfigured()) {
      throw new BggApiConfigError();
    }

    // For BGG-source runs with `force`: clear scraping_done on the target
    // set so the existing loop picks them up. Crash-resilient by design —
    // a server restart leaves enriched rows at true and the rest at false;
    // the normal (no-force) button resumes from there.
    if (source === 'bgg' && options.force) {
      if (options.onlyReferenced) {
        await prisma.$executeRaw`
          UPDATE bgg_games SET scraping_done = false
          WHERE bgg_id IN (SELECT DISTINCT bgg_id FROM games WHERE bgg_id IS NOT NULL)
        `;
      } else {
        await prisma.bggGame.updateMany({ data: { scrapingDone: false } });
      }
    }

    this.bulkStatus = {
      running: true,
      processed: 0,
      total: 0,
      skipped: 0,
      errors: 0,
      bytesTransferred: 0,
      etaSeconds: null,
      startedAt: new Date(),
    };

    this.stopRequested = false;
    this.batchProgress = null;

    const runner =
      source === 'cache'
        ? this.processBulkReextract.bind(this, options)
        : this.processBulkEnrichment.bind(this, options);

    runner().catch((error) => {
      console.error('[BggEnrichment] Fatal error:', error);
      this.bulkStatus.running = false;
      this.bulkStatus.completedAt = new Date();
    });

    return {
      started: true,
      message:
        source === 'cache'
          ? 'Cache-Re-Extraktion gestartet'
          : 'Bulk enrichment started',
    };
  }

  /** Distinct bggIds referenced by any per-event Game row. */
  private async getReferencedBggIds(): Promise<number[]> {
    const rows = await prisma.game.findMany({
      where: { bggId: { not: null } },
      select: { bggId: true },
      distinct: ['bggId'],
    });
    return rows
      .map((r) => r.bggId)
      .filter((id): id is number => typeof id === 'number');
  }

  /**
   * Get bulk enrichment status
   * Requirement 6b.1, 6b.2: Return status with bytes transferred and ETA
   */
  getBulkStatus(): BulkEnrichmentStatus {
    if (this.bulkStatus.running) {
      this.bulkStatus.etaSeconds = this.calculateEta();
    }
    return { ...this.bulkStatus };
  }

  /**
   * Stop bulk enrichment process (graceful stop)
   * Requirement 6d.1, 6d.2, 6d.3, 6d.5
   */
  stopBulkEnrichment(): { stopped: boolean; message: string; status: BulkEnrichmentStatus } {
    if (!this.bulkStatus.running) {
      return {
        stopped: false,
        message: 'No bulk enrichment is running',
        status: this.getBulkStatus(),
      };
    }

    this.stopRequested = true;
    
    return {
      stopped: true,
      message: 'Stop requested - will complete current batch and stop',
      status: this.getBulkStatus(),
    };
  }

  /**
   * Calculate ETA based on elapsed time and progress
   * Requirement 6b.5: Calculate ETA based on average processing rate
   */
  private calculateEta(): number | null {
    if (!this.bulkStatus.startedAt) return null;
    if (this.batchProgress) {
      // BGG runs: pace is set by the request limiter, so extrapolate
      // from the average time per batch.
      const { done, total } = this.batchProgress;
      if (done === 0) return null;
      const elapsedSeconds = (Date.now() - this.bulkStatus.startedAt.getTime()) / 1000;
      return Math.ceil((total - done) * (elapsedSeconds / done));
    }
    if (this.bulkStatus.processed === 0 || this.bulkStatus.total === 0) {
      return null;
    }
    const elapsedMs = Date.now() - this.bulkStatus.startedAt.getTime();
    const elapsedSeconds = elapsedMs / 1000;
    const rate = this.bulkStatus.processed / elapsedSeconds;
    const remaining = this.bulkStatus.total - this.bulkStatus.processed;
    return Math.ceil(remaining / rate);
  }

  /**
   * Format duration for logging
   */
  private formatDuration(seconds: number): string {
    if (seconds < 60) return `${seconds}s`;
    if (seconds < 3600) {
      const mins = Math.floor(seconds / 60);
      const secs = seconds % 60;
      return `${mins}m ${secs}s`;
    }
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    return `${hours}h ${mins}m`;
  }

  /**
   * Format bytes for logging
   * Requirement 6c.4: Format as KB/MB/GB
   */
  formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }


  /**
   * Legacy extractor for rows enriched by the former page scraper:
   * maps a stored `geekitemPreload.item` blob (`raw_preload`) to
   * EnrichmentData. Used by the "Aus Cache neu extrahieren" admin flow
   * for rows that have no `raw_xml_item` yet.
   */
  reextractFromRawPreload(item: any): EnrichmentData {
    const alternateNames: Array<{ name: string; language?: string }> = [];
    if (Array.isArray(item.alternatenames)) {
      for (const alt of item.alternatenames) {
        if (alt.name) {
          alternateNames.push({
            name: alt.name,
            language: alt.nameid ? undefined : alt.language,
          });
        }
      }
    }
    const links = item.links || {};
    const extractNames = (linkType: string): string[] => {
      const arr = links[linkType];
      if (!Array.isArray(arr)) return [];
      return arr.map((l: any) => l.name).filter(Boolean);
    };
    const sanitizeHtml = (html: string): string => {
      if (!html) return '';
      return html
        .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
        .replace(/\s*on\w+\s*=\s*["'][^"']*["']/gi, '')
        .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '');
    };
    const parseStat = (v: unknown): number | undefined => {
      if (v === null || v === undefined || v === '') return undefined;
      const n = parseInt(String(v), 10);
      return Number.isFinite(n) && n > 0 ? n : undefined;
    };
    return {
      alternateNames,
      primaryName: item.name || '',
      description: sanitizeHtml(item.description || ''),
      shortDescription: item.short_description || '',
      slug: item.href || '',
      designers: extractNames('boardgamedesigner'),
      artists: extractNames('boardgameartist'),
      publishers: extractNames('boardgamepublisher'),
      categories: extractNames('boardgamecategory'),
      mechanics: extractNames('boardgamemechanic'),
      minPlayers: parseStat(item.minplayers),
      maxPlayers: parseStat(item.maxplayers),
      minPlaytime: parseStat(item.minplaytime),
      maxPlaytime: parseStat(item.maxplaytime),
    };
  }


  /**
   * Re-derive EnrichmentData from whatever raw blob a row has stored,
   * without network: the XML API item when present (current source),
   * else the legacy `geekitemPreload.item` for rows enriched by the old
   * page scraper.
   */
  reextractFromStoredRow(row: { rawXmlItem: unknown; rawPreload: unknown }): EnrichmentData {
    if (row.rawXmlItem && typeof row.rawXmlItem === 'object') {
      return mapXmlItemToEnrichment(row.rawXmlItem as BggXmlItem);
    }
    if (row.rawPreload && typeof row.rawPreload === 'object') {
      return this.reextractFromRawPreload(row.rawPreload);
    }
    throw new Error('Row has no stored rawXmlItem or rawPreload to re-extract from');
  }

  /**
   * Enrich a single game
   * Requirements 6.1, 6.3, 5.5
   */
  async enrichGame(bggId: number, force: boolean = false): Promise<EnrichmentData> {
    // Check if game exists
    const game = await prisma.bggGame.findUnique({
      where: { id: bggId },
    });
    
    if (!game) {
      throw new Error(`Game with BGG ID ${bggId} not found`);
    }
    
    // Skip if already enriched (unless force)
    if (game.scrapingDone && !force) {
      if (game.enrichmentData) {
        return game.enrichmentData as unknown as EnrichmentData;
      }
    }
    
    // One-id request through the shared, rate-limited client queue.
    const { items } = await this.client.fetchThings([bggId]);
    const item = items.get(bggId);
    if (!item) {
      throw new BggItemNotFoundError(bggId);
    }

    return this.storeEnrichment(bggId, item);
  }

  /** Map + persist one XML item (enrichment, raw item) and refresh the search cache. */
  private async storeEnrichment(bggId: number, item: BggXmlItem): Promise<EnrichmentData> {
    const enrichmentData = mapXmlItemToEnrichment(item);
    await prisma.bggGame.update({
      where: { id: bggId },
      data: {
        scrapingDone: true,
        enrichedAt: new Date(),
        enrichmentData: enrichmentData as any,
        rawXmlItem: item as any,
      },
    });
    bggCache.updateGameAlternateNames(
      bggId,
      enrichmentData.alternateNames.map((a) => a.name),
    );
    return enrichmentData;
  }

  /**
   * Process bulk enrichment in background: batches of up to 20 ids, one
   * `thing` request per batch through the shared client (which owns the
   * pacing), then one row update per game.
   * Requirements 6a.3, 6a.4, 6b.6, 6c.3, 6c.4
   */
  private async processBulkEnrichment(
    options: { onlyReferenced?: boolean } = {},
  ): Promise<void> {
    const LOG_INTERVAL_MS = 60000; // Log every 60 seconds

    // Build the WHERE clause. Always filters by scraping_done=false; the
    // optional `onlyReferenced` flag intersects with bggIds referenced
    // by any per-event Game row.
    const whereTodo: any = { scrapingDone: false };
    const whereDone: any = { scrapingDone: true };
    if (options.onlyReferenced) {
      const refs = await this.getReferencedBggIds();
      whereTodo.id = { in: refs };
      whereDone.id = { in: refs };
    }

    const [needingEnrichment, alreadyEnriched] = await Promise.all([
      prisma.bggGame.count({ where: whereTodo }),
      prisma.bggGame.count({ where: whereDone }),
    ]);

    this.bulkStatus.total = needingEnrichment;
    this.bulkStatus.skipped = alreadyEnriched;

    // Get all games needing enrichment, sorted by year_published DESC (newest first)
    // Requirement 6a.5: Sort by year_published descending so newer games are enriched first
    const games = await prisma.bggGame.findMany({
      where: whereTodo,
      select: { id: true, yearPublished: true },
      orderBy: { yearPublished: 'desc' },
    });

    const totalBatches = Math.ceil(games.length / BGG_THING_MAX_IDS);
    this.batchProgress = { done: 0, total: totalBatches };
    console.log(
      `[BggEnrichment] Starting bulk enrichment of ${needingEnrichment} games in ${totalBatches} ` +
        `BGG XML API batches (${alreadyEnriched} already enriched${options.onlyReferenced ? ', referenced only' : ''})`,
    );

    let lastLogTime = Date.now();
    let consecutiveErrors = 0;

    for (let offset = 0; offset < games.length; offset += BGG_THING_MAX_IDS) {
      // Check for stop request before each batch
      if (this.stopRequested) {
        this.finishBulkEnrichment('Stopped by user');
        return;
      }

      const batchIds = games.slice(offset, offset + BGG_THING_MAX_IDS).map((g) => g.id);

      let result;
      try {
        result = await this.client.fetchThings(batchIds);
      } catch (error) {
        this.bulkStatus.errors += batchIds.length;

        // Bad/expired token, Cloudflare challenge or missing token: no
        // point continuing. Rows of this batch stay pending.
        if (error instanceof BggApiAuthError || error instanceof BggApiConfigError) {
          console.error(`[BggEnrichment] Fatal BGG API error: ${error.message}`);
          this.finishBulkEnrichment(error.message);
          return;
        }

        consecutiveErrors++;
        if (consecutiveErrors >= BggEnrichmentService.MAX_CONSECUTIVE_ERRORS) {
          console.error(`[BggEnrichment] Too many consecutive errors (${consecutiveErrors}), stopping`);
          this.finishBulkEnrichment(`Too many consecutive errors (${consecutiveErrors})`);
          return;
        }
        console.error(
          `[BggEnrichment] Batch starting at game ${batchIds[0]} failed (${batchIds.length} games left pending):`,
          error,
        );
        this.batchProgress.done++;
        continue;
      }

      // A batch that came back from BGG means the API path is healthy.
      consecutiveErrors = 0;
      this.bulkStatus.bytesTransferred += result.bytes;

      for (const id of batchIds) {
        const item = result.items.get(id);
        if (!item) {
          // Per-row data condition (deleted/unknown id on BGG), not an
          // infrastructure problem: count it as an error for the operator
          // but don't advance the consecutive-error counter. Mark it
          // scraping_done so a resumed run doesn't retry it forever;
          // enrichmentData stays null.
          this.bulkStatus.errors++;
          console.warn(`[BggEnrichment] Game ${id}: not returned by BGG XML API (skipped, not counted as consecutive)`);
          try {
            await prisma.bggGame.update({
              where: { id },
              data: { scrapingDone: true, enrichedAt: new Date() },
            });
          } catch (e) {
            console.error(`[BggEnrichment] Failed to mark ${id} as done:`, e);
          }
          continue;
        }

        try {
          await this.storeEnrichment(id, item);
          this.bulkStatus.processed++;
          consecutiveErrors = 0;
        } catch (error) {
          this.bulkStatus.errors++;
          consecutiveErrors++;
          console.error(`[BggEnrichment] Error storing enrichment for game ${id}:`, error);
          if (consecutiveErrors >= BggEnrichmentService.MAX_CONSECUTIVE_ERRORS) {
            console.error(`[BggEnrichment] Too many consecutive errors (${consecutiveErrors}), stopping`);
            this.finishBulkEnrichment(`Too many consecutive errors (${consecutiveErrors})`);
            return;
          }
        }
      }

      this.batchProgress.done++;

      // Broadcast progress after every batch (one batch ≈ one request interval)
      adminSseManager.broadcast({
        type: 'bgg:enrich-progress',
        running: true,
        processed: this.bulkStatus.processed,
        total: this.bulkStatus.total,
        skipped: this.bulkStatus.skipped,
        errors: this.bulkStatus.errors,
        bytesTransferred: this.bulkStatus.bytesTransferred,
        etaSeconds: this.calculateEta(),
      });

      // Log progress every 60 seconds
      const now = Date.now();
      if (now - lastLogTime >= LOG_INTERVAL_MS) {
        lastLogTime = now;
        const eta = this.calculateEta();
        const etaStr = eta ? this.formatDuration(eta) : 'calculating...';
        console.log(
          `[BggEnrichment] Progress: ${this.bulkStatus.processed}/${this.bulkStatus.total} games enriched ` +
          `(batch ${this.batchProgress.done}/${this.batchProgress.total}, ` +
          `${this.bulkStatus.skipped} skipped, ${this.bulkStatus.errors} errors) - ` +
          `${this.formatBytes(this.bulkStatus.bytesTransferred)} transferred - ETA: ${etaStr}`
        );
      }
    }

    this.finishBulkEnrichment('Completed');
  }

  /**
   * Re-extract enrichmentData from the stored raw blobs (`raw_xml_item`
   * preferred, legacy `raw_preload` otherwise). Zero network. Used after
   * the mapper/extractor learns a new field that lives in the raw blob.
   */
  private async processBulkReextract(
    options: { onlyReferenced?: boolean } = {},
  ): Promise<void> {
    // Prisma requires `JsonNullValueFilter` for null-comparison on JSON
    // fields. `not: 'JsonNull'` matches any non-null JSONB value.
    const where: any = {
      OR: [{ rawXmlItem: { not: 'JsonNull' } }, { rawPreload: { not: 'JsonNull' } }],
    };
    if (options.onlyReferenced) {
      const refs = await this.getReferencedBggIds();
      where.id = { in: refs };
    }

    const total = await prisma.bggGame.count({ where });
    this.bulkStatus.total = total;
    this.bulkStatus.skipped = 0;
    console.log(
      `[BggEnrichment] Cache re-extract over ${total} games` +
        (options.onlyReferenced ? ' (referenced only)' : ''),
    );

    // Iterate in batches; we sort by id for deterministic ordering and
    // page through with `skip`. Updates only mutate enrichmentData /
    // enrichedAt — the WHERE clause (either raw blob present) still
    // matches every row across pages.
    const BATCH = 500;
    let cursor = 0;
    let lastBroadcast = 0;
    for (;;) {
      if (this.stopRequested) {
        this.finishBulkEnrichment('Stopped by user');
        return;
      }

      const batch = await prisma.bggGame.findMany({
        where,
        select: { id: true, rawXmlItem: true, rawPreload: true },
        orderBy: { id: 'asc' },
        skip: cursor,
        take: BATCH,
      });
      if (batch.length === 0) break;

      for (const row of batch) {
        try {
          const newEnrichment = this.reextractFromStoredRow(row);
          await prisma.bggGame.update({
            where: { id: row.id },
            data: {
              enrichmentData: newEnrichment as any,
              enrichedAt: new Date(),
            },
          });
          const altNames = newEnrichment.alternateNames.map((a) => a.name);
          bggCache.updateGameAlternateNames(row.id, altNames);
          this.bulkStatus.processed++;
        } catch (err) {
          this.bulkStatus.errors++;
          const msg = err instanceof Error ? err.message : String(err);
          console.error(`[BggEnrichment/cache] re-extract failed for ${row.id}: ${msg}`);
        }
      }
      cursor += batch.length;

      // Broadcast progress every ~1% or every 100 rows.
      if (this.bulkStatus.processed - lastBroadcast >= 100) {
        lastBroadcast = this.bulkStatus.processed;
        adminSseManager.broadcast({
          type: 'bgg:enrich-progress',
          running: true,
          processed: this.bulkStatus.processed,
          total: this.bulkStatus.total,
          skipped: this.bulkStatus.skipped,
          errors: this.bulkStatus.errors,
          bytesTransferred: this.bulkStatus.bytesTransferred,
          etaSeconds: this.calculateEta(),
        });
      }
    }

    this.finishBulkEnrichment('Cache re-extract completed');
  }

  /**
   * Finish bulk enrichment and log summary
   */
  private finishBulkEnrichment(reason: string): void {
    this.bulkStatus.running = false;
    this.bulkStatus.completedAt = new Date();
    this.bulkStatus.etaSeconds = null;
    this.bulkStatus.stopReason = reason;
    this.batchProgress = null;

    const elapsed = this.bulkStatus.completedAt.getTime() - (this.bulkStatus.startedAt?.getTime() || 0);
    const durationSeconds = Math.floor(elapsed / 1000);
    console.log(
      `[BggEnrichment] ${reason}: ${this.bulkStatus.processed} games enriched ` +
      `(${this.bulkStatus.skipped} skipped, ${this.bulkStatus.errors} errors) ` +
      `in ${this.formatDuration(durationSeconds)} - ` +
      `Total data transferred: ${this.formatBytes(this.bulkStatus.bytesTransferred)}`
    );

    adminSseManager.broadcast({
      type: 'bgg:enrich-complete',
      processed: this.bulkStatus.processed,
      total: this.bulkStatus.total,
      skipped: this.bulkStatus.skipped,
      errors: this.bulkStatus.errors,
      bytesTransferred: this.bulkStatus.bytesTransferred,
      durationSeconds,
      stopReason: reason,
    });
  }
}

// Export singleton instance
export const bggEnrichmentService = new BggEnrichmentService();
export { BggEnrichmentService };
