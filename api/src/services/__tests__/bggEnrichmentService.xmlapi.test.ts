/**
 * BggEnrichmentService on top of the BGG XML API client: single-game
 * enrichment and the batched bulk loop (batching, missing ids, fatal auth
 * errors, stop requests, consecutive-error limit, progress reporting).
 *
 * Prisma and the XML client are replaced by fakes; pacing is the client's
 * job and is covered in bggXmlApiClient.test.ts.
 */

import { BggEnrichmentService, BggThingFetcher } from '../bggEnrichmentService';
import {
  BggApiAuthError,
  BggApiConfigError,
  BggApiError,
  BggItemNotFoundError,
  BggXmlItem,
  FetchThingsResult,
} from '../bggXmlApiClient';
import { prisma } from '../../lib/prisma';
import { bggCache } from '../bggCache';
import { adminSseManager } from '../adminSse.service';
import pageFetchService from '../pageFetchService';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    bggGame: {
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    game: { findMany: jest.fn() },
    $executeRaw: jest.fn(),
  },
}));

jest.mock('../pageFetchService', () => ({
  __esModule: true,
  default: { fetchBggPage: jest.fn() },
}));

const mockPrisma = prisma as unknown as {
  bggGame: Record<string, jest.Mock>;
  $executeRaw: jest.Mock;
};

function fakeItem(id: number): BggXmlItem {
  return {
    id: String(id),
    type: 'boardgame',
    name: [
      { type: 'primary', value: `Game ${id}` },
      { type: 'alternate', value: `Spiel ${id}` },
    ],
    link: [{ type: 'boardgamedesigner', id: '1', value: 'Designer' }],
    minplayers: { value: '2' },
    maxplayers: { value: '5' },
  };
}

function okResult(ids: number[], missing: number[] = []): FetchThingsResult {
  const items = new Map<number, BggXmlItem>();
  for (const id of ids) if (!missing.includes(id)) items.set(id, fakeItem(id));
  return { items, missingIds: missing.filter((m) => ids.includes(m)), bytes: 1000 };
}

function makeClient(
  impl: (ids: number[]) => Promise<FetchThingsResult> = async (ids) => okResult(ids),
  configured = true,
) {
  const fetchThings = jest.fn(impl);
  const client: BggThingFetcher = { fetchThings, isConfigured: () => configured };
  return { client, fetchThings };
}

function games(n: number, startId = 1) {
  return Array.from({ length: n }, (_, i) => ({ id: startId + i, yearPublished: 2020 }));
}

async function waitForIdle(service: BggEnrichmentService) {
  for (let i = 0; i < 300; i++) {
    if (!service.getBulkStatus().running) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error('bulk run did not finish');
}

describe('BggEnrichmentService (XML API)', () => {
  let altNamesSpy: jest.SpyInstance;
  let broadcastSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    altNamesSpy = jest.spyOn(bggCache, 'updateGameAlternateNames').mockImplementation(() => undefined);
    broadcastSpy = jest.spyOn(adminSseManager, 'broadcast').mockImplementation(() => undefined);
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockPrisma.bggGame.update.mockResolvedValue({});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('enrichGame', () => {
    it('fetches one id through the client, stores enrichment + raw xml item, updates the cache', async () => {
      mockPrisma.bggGame.findUnique.mockResolvedValue({ id: 7, scrapingDone: false, enrichmentData: null });
      const { client, fetchThings } = makeClient();
      const service = new BggEnrichmentService(client);

      const result = await service.enrichGame(7);

      expect(fetchThings).toHaveBeenCalledWith([7]);
      expect(result.primaryName).toBe('Game 7');
      expect(result.alternateNames).toEqual([{ name: 'Spiel 7' }]);
      expect(result.minPlayers).toBe(2);

      const call = mockPrisma.bggGame.update.mock.calls[0][0];
      expect(call.where).toEqual({ id: 7 });
      expect(call.data.scrapingDone).toBe(true);
      expect(call.data.enrichedAt).toBeInstanceOf(Date);
      expect(call.data.enrichmentData).toEqual(result);
      expect(call.data.rawXmlItem).toEqual(fakeItem(7));
      expect(call.data).not.toHaveProperty('rawPreload');
      expect(altNamesSpy).toHaveBeenCalledWith(7, ['Spiel 7']);
      expect(pageFetchService.fetchBggPage).not.toHaveBeenCalled();
    });

    it('re-fetches an enriched game when force=true', async () => {
      mockPrisma.bggGame.findUnique.mockResolvedValue({
        id: 7,
        scrapingDone: true,
        enrichmentData: { primaryName: 'Old' },
      });
      const { client, fetchThings } = makeClient();
      const service = new BggEnrichmentService(client);

      const result = await service.enrichGame(7, true);

      expect(fetchThings).toHaveBeenCalledTimes(1);
      expect(result.primaryName).toBe('Game 7');
    });

    it('returns stored data without fetching when already enriched and not forced', async () => {
      const stored = { primaryName: 'Stored' };
      mockPrisma.bggGame.findUnique.mockResolvedValue({ id: 7, scrapingDone: true, enrichmentData: stored });
      const { client, fetchThings } = makeClient();

      const result = await new BggEnrichmentService(client).enrichGame(7);

      expect(result).toBe(stored);
      expect(fetchThings).not.toHaveBeenCalled();
    });

    it('throws BggItemNotFoundError and writes nothing when BGG has no such item', async () => {
      mockPrisma.bggGame.findUnique.mockResolvedValue({ id: 7, scrapingDone: false, enrichmentData: null });
      const { client } = makeClient(async (ids) => okResult(ids, [7]));

      await expect(new BggEnrichmentService(client).enrichGame(7)).rejects.toThrow(BggItemNotFoundError);
      expect(mockPrisma.bggGame.update).not.toHaveBeenCalled();
    });

    it('propagates client errors (e.g. missing token) without writing', async () => {
      mockPrisma.bggGame.findUnique.mockResolvedValue({ id: 7, scrapingDone: false, enrichmentData: null });
      const { client } = makeClient(async () => {
        throw new BggApiConfigError();
      }, false);

      await expect(new BggEnrichmentService(client).enrichGame(7)).rejects.toThrow(BggApiConfigError);
      expect(mockPrisma.bggGame.update).not.toHaveBeenCalled();
    });
  });

  describe('bulk enrichment', () => {
    function setupGames(list: Array<{ id: number; yearPublished: number }>, done = 3) {
      mockPrisma.bggGame.count.mockImplementation(async (args: any) =>
        args.where.scrapingDone ? done : list.length,
      );
      mockPrisma.bggGame.findMany.mockResolvedValue(list);
    }

    it('refuses to start a BGG run without a token, before touching the DB', async () => {
      const { client } = makeClient(undefined, false);
      const service = new BggEnrichmentService(client);

      await expect(service.startBulkEnrichment({ force: true })).rejects.toThrow(BggApiConfigError);
      expect(mockPrisma.bggGame.updateMany).not.toHaveBeenCalled();
      expect(mockPrisma.$executeRaw).not.toHaveBeenCalled();
      expect(service.getBulkStatus().running).toBe(false);
    });

    it('still allows a cache re-extract run without a token', async () => {
      mockPrisma.bggGame.count.mockResolvedValue(0);
      mockPrisma.bggGame.findMany.mockResolvedValue([]);
      const { client } = makeClient(undefined, false);
      const service = new BggEnrichmentService(client);

      await expect(service.startBulkEnrichment({ source: 'cache' })).resolves.toEqual(
        expect.objectContaining({ started: true }),
      );
      await waitForIdle(service);
    });

    it('requests games in batches of 20, preserving the newest-first order', async () => {
      const list = games(45);
      setupGames(list);
      const { client, fetchThings } = makeClient();
      const service = new BggEnrichmentService(client);

      await service.startBulkEnrichment();
      await waitForIdle(service);

      expect(mockPrisma.bggGame.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { scrapingDone: false }, orderBy: { yearPublished: 'desc' } }),
      );
      expect(fetchThings.mock.calls.map((c) => c[0].length)).toEqual([20, 20, 5]);
      expect(fetchThings.mock.calls.flatMap((c) => c[0])).toEqual(list.map((g) => g.id));

      const status = service.getBulkStatus();
      expect(status).toEqual(
        expect.objectContaining({
          running: false,
          processed: 45,
          total: 45,
          skipped: 3,
          errors: 0,
          bytesTransferred: 3000,
          stopReason: 'Completed',
        }),
      );
      expect(mockPrisma.bggGame.update).toHaveBeenCalledTimes(45);
      const data = mockPrisma.bggGame.update.mock.calls[0][0].data;
      expect(data.rawXmlItem).toEqual(fakeItem(1));
      expect(data).not.toHaveProperty('rawPreload');
      expect(pageFetchService.fetchBggPage).not.toHaveBeenCalled();
    });

    it('broadcasts admin SSE progress after every batch and a completion event', async () => {
      setupGames(games(45));
      const { client } = makeClient();
      const service = new BggEnrichmentService(client);

      await service.startBulkEnrichment();
      await waitForIdle(service);

      const events = broadcastSpy.mock.calls.map((c) => c[0]);
      const progress = events.filter((e) => e.type === 'bgg:enrich-progress');
      expect(progress.map((e) => e.processed)).toEqual([20, 40, 45]);
      expect(events[events.length - 1]).toEqual(
        expect.objectContaining({ type: 'bgg:enrich-complete', processed: 45, stopReason: 'Completed' }),
      );
    });

    it('treats ids missing from the response as per-row errors and marks them done', async () => {
      setupGames(games(5));
      const { client } = makeClient(async (ids) => okResult(ids, [2, 4]));
      const service = new BggEnrichmentService(client);

      await service.startBulkEnrichment();
      await waitForIdle(service);

      const status = service.getBulkStatus();
      expect(status.processed).toBe(3);
      expect(status.errors).toBe(2);
      expect(status.stopReason).toBe('Completed');

      const missingUpdates = mockPrisma.bggGame.update.mock.calls
        .map((c) => c[0])
        .filter((c) => c.where.id === 2 || c.where.id === 4);
      expect(missingUpdates).toHaveLength(2);
      for (const u of missingUpdates) {
        expect(u.data.scrapingDone).toBe(true);
        expect(u.data.enrichedAt).toBeInstanceOf(Date);
        expect(u.data).not.toHaveProperty('enrichmentData');
      }
    });

    it('missing ids do not count towards the consecutive-error limit', async () => {
      const list = games(20 * 12);
      setupGames(list);
      // Every id missing in every batch: 12 batches > MAX_CONSECUTIVE_ERRORS (10)
      const { client } = makeClient(async (ids) => okResult(ids, ids));
      const service = new BggEnrichmentService(client);

      await service.startBulkEnrichment();
      await waitForIdle(service);

      expect(service.getBulkStatus()).toEqual(
        expect.objectContaining({ stopReason: 'Completed', errors: 240, processed: 0 }),
      );
    });

    it('stops the run on a fatal auth error with a clear reason', async () => {
      setupGames(games(60));
      let call = 0;
      const { client, fetchThings } = makeClient(async (ids) => {
        call++;
        if (call === 2) {
          throw new BggApiAuthError('BGG API rejected the request (HTTP 401) - BGG_API_TOKEN is invalid or expired', 401);
        }
        return okResult(ids);
      });
      const service = new BggEnrichmentService(client);

      await service.startBulkEnrichment();
      await waitForIdle(service);

      expect(fetchThings).toHaveBeenCalledTimes(2);
      const status = service.getBulkStatus();
      expect(status.processed).toBe(20);
      expect(status.stopReason).toMatch(/BGG API.*401.*token/i);
      const complete = broadcastSpy.mock.calls.map((c) => c[0]).find((e) => e.type === 'bgg:enrich-complete');
      expect(complete.stopReason).toBe(status.stopReason);
      // The failed batch's rows are left pending (not marked done)
      const updatedIds = mockPrisma.bggGame.update.mock.calls.map((c) => c[0].where.id);
      expect(updatedIds).not.toContain(21);
    });

    it('stops after too many consecutive failed batches', async () => {
      setupGames(games(20 * 15));
      const { client, fetchThings } = makeClient(async () => {
        throw new BggApiError('BGG API request failed after 4 attempts: HTTP 503', 503, true);
      });
      const service = new BggEnrichmentService(client);

      await service.startBulkEnrichment();
      await waitForIdle(service);

      expect(fetchThings).toHaveBeenCalledTimes(10);
      const status = service.getBulkStatus();
      expect(status.stopReason).toBe('Too many consecutive errors (10)');
      expect(status.errors).toBe(200);
      expect(mockPrisma.bggGame.update).not.toHaveBeenCalled();
    });

    it('a successful batch resets the consecutive-error counter', async () => {
      setupGames(games(20 * 20));
      let call = 0;
      const { client } = makeClient(async (ids) => {
        call++;
        // fail 9, succeed 1, fail 9, succeed 1
        if (call % 10 !== 0) throw new BggApiError('HTTP 503', 503, true);
        return okResult(ids);
      });
      const service = new BggEnrichmentService(client);

      await service.startBulkEnrichment();
      await waitForIdle(service);

      expect(service.getBulkStatus().stopReason).toBe('Completed');
      expect(service.getBulkStatus().processed).toBe(40);
    });

    it('honours a stop request between batches', async () => {
      setupGames(games(100));
      let service: BggEnrichmentService;
      let call = 0;
      const { client, fetchThings } = makeClient(async (ids) => {
        call++;
        if (call === 2) service.stopBulkEnrichment();
        return okResult(ids);
      });
      service = new BggEnrichmentService(client);

      await service.startBulkEnrichment();
      await waitForIdle(service);

      expect(fetchThings).toHaveBeenCalledTimes(2);
      expect(service.getBulkStatus()).toEqual(
        expect.objectContaining({ processed: 40, stopReason: 'Stopped by user' }),
      );
    });

    it('restricts to referenced games when onlyReferenced is set', async () => {
      (prisma as any).game.findMany.mockResolvedValue([{ bggId: 5 }, { bggId: 9 }]);
      setupGames([
        { id: 9, yearPublished: 2024 },
        { id: 5, yearPublished: 2010 },
      ]);
      const { client, fetchThings } = makeClient();
      const service = new BggEnrichmentService(client);

      await service.startBulkEnrichment({ onlyReferenced: true });
      await waitForIdle(service);

      expect(mockPrisma.bggGame.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { scrapingDone: false, id: { in: [5, 9] } } }),
      );
      expect(fetchThings).toHaveBeenCalledWith([9, 5]);
    });
  });
});
