/**
 * Re-extract ("Aus Cache neu extrahieren") must use the XML mapper for
 * rows that carry a stored XML API item and fall back to the legacy
 * geekitemPreload extractor for rows that only have raw_preload. It must
 * never touch the stored raw blobs.
 */

import * as fs from 'fs';
import * as path from 'path';
import { BggEnrichmentService } from '../bggEnrichmentService';
import { parseThingResponse } from '../bggXmlApiClient';
import { prisma } from '../../lib/prisma';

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

const mockPrisma = prisma as unknown as {
  bggGame: Record<string, jest.Mock>;
};

const xmlItem = parseThingResponse(
  fs.readFileSync(path.join(__dirname, 'fixtures', 'bgg-thing-224517-13.xml'), 'utf8'),
).get(224517)!;

const legacyPreload = {
  name: 'Legacy Name',
  href: '/boardgame/1/legacy-name',
  description: '<p>Legacy</p>',
  alternatenames: [{ name: 'Alt Legacy', language: 'German' }],
  links: { boardgamedesigner: [{ name: 'Legacy Designer' }] },
  minplayers: '1',
};

async function waitForIdle(service: BggEnrichmentService) {
  for (let i = 0; i < 100; i++) {
    if (!service.getBulkStatus().running) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('bulk run did not finish');
}

describe('BggEnrichmentService re-extract', () => {
  const service = new BggEnrichmentService();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('reextractFromStoredRow', () => {
    it('uses the XML mapper when rawXmlItem is present (even if rawPreload exists too)', () => {
      const e = service.reextractFromStoredRow({ rawXmlItem: xmlItem, rawPreload: legacyPreload });
      expect(e.primaryName).toBe('Brass: Birmingham');
      expect(e.slug).toBe('/boardgame/224517/brass-birmingham');
    });

    it('uses the legacy preload extractor when only rawPreload is present', () => {
      const e = service.reextractFromStoredRow({ rawXmlItem: null, rawPreload: legacyPreload });
      expect(e.primaryName).toBe('Legacy Name');
      expect(e.slug).toBe('/boardgame/1/legacy-name');
      expect(e.designers).toEqual(['Legacy Designer']);
      expect(e.minPlayers).toBe(1);
    });

    it('throws when neither blob is present', () => {
      expect(() => service.reextractFromStoredRow({ rawXmlItem: null, rawPreload: null })).toThrow(
        /no stored/i,
      );
    });
  });

  describe('bulk cache re-extract', () => {
    it('covers rows with either blob and writes only enrichmentData/enrichedAt', async () => {
      mockPrisma.bggGame.count.mockResolvedValue(2);
      mockPrisma.bggGame.findMany
        .mockResolvedValueOnce([
          { id: 224517, rawXmlItem: xmlItem, rawPreload: null },
          { id: 1, rawXmlItem: null, rawPreload: legacyPreload },
        ])
        .mockResolvedValueOnce([]);
      mockPrisma.bggGame.update.mockResolvedValue({});

      const svc = new BggEnrichmentService();
      await svc.startBulkEnrichment({ source: 'cache' });
      await waitForIdle(svc);

      const where = mockPrisma.bggGame.count.mock.calls[0][0].where;
      expect(where).toEqual({
        OR: [{ rawXmlItem: { not: 'JsonNull' } }, { rawPreload: { not: 'JsonNull' } }],
      });
      const select = mockPrisma.bggGame.findMany.mock.calls[0][0].select;
      expect(select).toEqual({ id: true, rawXmlItem: true, rawPreload: true });

      expect(mockPrisma.bggGame.update).toHaveBeenCalledTimes(2);
      const [first, second] = mockPrisma.bggGame.update.mock.calls.map((c) => c[0]);
      expect(first.where).toEqual({ id: 224517 });
      expect(first.data.enrichmentData.primaryName).toBe('Brass: Birmingham');
      expect(second.data.enrichmentData.primaryName).toBe('Legacy Name');
      for (const call of [first, second]) {
        expect(Object.keys(call.data).sort()).toEqual(['enrichedAt', 'enrichmentData']);
      }
      expect(svc.getBulkStatus()).toEqual(
        expect.objectContaining({ processed: 2, errors: 0, stopReason: 'Cache re-extract completed' }),
      );
    });
  });
});
