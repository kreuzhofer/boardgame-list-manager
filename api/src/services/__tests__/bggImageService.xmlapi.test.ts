/**
 * BggImageService on top of the BGG XML API: image URLs come from a stored
 * raw XML item when available, otherwise from batched `thing` lookups via
 * the shared client. Images are downloaded directly from the BGG CDN and
 * converted to the two cached JPEG sizes.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import sharp from 'sharp';
import { BggImageService } from '../bggImageService';
import { BggThingBatcher } from '../bggThingBatcher';
import {
  BggApiAuthError,
  BggApiConfigError,
  BggXmlItem,
  FetchThingsResult,
} from '../bggXmlApiClient';
import { prisma } from '../../lib/prisma';

jest.mock('../../lib/prisma', () => ({
  prisma: { bggGame: { findUnique: jest.fn() } },
}));

const findUnique = (prisma as any).bggGame.findUnique as jest.Mock;

const IMAGE_URL = (id: number) => `https://cf.geekdo-images.com/x__original/img/sig=/0x0/pic${id}.jpg`;
const THUMB_URL = (id: number) => `https://cf.geekdo-images.com/x__small/img/sig=/fit-in/200x150/pic${id}.jpg`;

function xmlItem(id: number, opts: { image?: boolean; thumbnail?: boolean } = { image: true, thumbnail: true }): BggXmlItem {
  return {
    id: String(id),
    type: 'boardgame',
    ...(opts.image ? { image: IMAGE_URL(id) } : {}),
    ...(opts.thumbnail ? { thumbnail: THUMB_URL(id) } : {}),
  };
}

let sourcePng: Buffer;

beforeAll(async () => {
  sourcePng = await sharp({
    create: { width: 300, height: 200, channels: 3, background: { r: 200, g: 50, b: 50 } },
  })
    .png()
    .toBuffer();
});

describe('BggImageService (XML API)', () => {
  let tempDir: string;
  let fetchThings: jest.Mock<Promise<FetchThingsResult>, [number[]]>;
  let cdnFetch: jest.SpyInstance;

  function makeService(windowMs = 0) {
    const service = new BggImageService(tempDir, new BggThingBatcher({ fetchThings }, windowMs));
    (service as any).scrapeEnabled = true;
    return service;
  }

  function okResult(ids: number[], build: (id: number) => BggXmlItem | null = (id) => xmlItem(id)): FetchThingsResult {
    const items = new Map<number, BggXmlItem>();
    for (const id of ids) {
      const it = build(id);
      if (it) items.set(id, it);
    }
    return { items, missingIds: ids.filter((id) => !items.has(id)), bytes: 100 };
  }

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bgg-image-xml-'));
    fetchThings = jest.fn(async (ids: number[]) => okResult(ids));
    findUnique.mockReset().mockResolvedValue(null);
    cdnFetch = jest
      .spyOn(global, 'fetch')
      .mockImplementation(async () => new Response(new Uint8Array(sourcePng), { status: 200 }));
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('uses image URLs from a stored raw XML item without calling the API', async () => {
    findUnique.mockResolvedValue({ rawXmlItem: xmlItem(42) });
    const service = makeService();

    const p = await service.getImage(42, 'micro');

    expect(p).toBe(path.join(tempDir, '42-micro.jpg'));
    expect(fetchThings).not.toHaveBeenCalled();
    expect(findUnique).toHaveBeenCalledWith({ where: { id: 42 }, select: { rawXmlItem: true } });
    expect(cdnFetch).toHaveBeenCalledTimes(1);
    expect(cdnFetch.mock.calls[0][0]).toBe(IMAGE_URL(42));
  });

  it('looks up the item via the XML API when nothing is stored', async () => {
    const service = makeService();

    const p = await service.getImage(42, 'square200');

    expect(p).toBe(path.join(tempDir, '42-square200.jpg'));
    expect(fetchThings).toHaveBeenCalledWith([42]);
  });

  it('writes both sizes as JPEG with the expected square dimensions from one download', async () => {
    const service = makeService();

    await service.getImage(42, 'micro');

    const micro = await sharp(fs.readFileSync(path.join(tempDir, '42-micro.jpg'))).metadata();
    const sq = await sharp(fs.readFileSync(path.join(tempDir, '42-square200.jpg'))).metadata();
    expect([micro.format, micro.width, micro.height]).toEqual(['jpeg', 64, 64]);
    expect([sq.format, sq.width, sq.height]).toEqual(['jpeg', 200, 200]);
    expect(cdnFetch).toHaveBeenCalledTimes(1);
  });

  it('falls back to the thumbnail URL when the item has no full image', async () => {
    fetchThings.mockImplementation(async (ids) => okResult(ids, (id) => xmlItem(id, { thumbnail: true })));
    const service = makeService();

    await service.getImage(42, 'micro');

    expect(cdnFetch.mock.calls[0][0]).toBe(THUMB_URL(42));
  });

  it('coalesces concurrent lookups for many games into batched requests', async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    try {
      const service = makeService(250);
      const ids = Array.from({ length: 25 }, (_, i) => 100 + i);

      const all = Promise.all(ids.map((id) => service.getImage(id, 'micro')));
      await jest.advanceTimersByTimeAsync(300);
      jest.useRealTimers();
      const paths = await all;

      expect(fetchThings.mock.calls.map((c) => c[0].length)).toEqual([20, 5]);
      expect(paths.every((p) => p !== null)).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it('creates the no-image marker when BGG returns the item without any image', async () => {
    fetchThings.mockImplementation(async (ids) => okResult(ids, (id) => xmlItem(id, {})));
    const service = makeService();

    expect(await service.getImage(42, 'micro')).toBeNull();
    expect(service.hasNoImageMarker(42)).toBe(true);
    expect(cdnFetch).not.toHaveBeenCalled();
  });

  it('creates the no-image marker when the stored XML item has no image, without calling the API', async () => {
    findUnique.mockResolvedValue({ rawXmlItem: xmlItem(42, {}) });
    const service = makeService();

    expect(await service.getImage(42, 'micro')).toBeNull();
    expect(service.hasNoImageMarker(42)).toBe(true);
    expect(fetchThings).not.toHaveBeenCalled();
  });

  it('treats an item missing from the response as not found: null, no marker (retry later)', async () => {
    fetchThings.mockImplementation(async (ids) => okResult(ids, () => null));
    const service = makeService();

    expect(await service.getImage(42, 'micro')).toBeNull();
    expect(service.hasNoImageMarker(42)).toBe(false);
  });

  it.each([
    ['auth error', new BggApiAuthError('BGG API rejected the request (HTTP 401) - BGG_API_TOKEN is invalid or expired', 401)],
    ['missing token', new BggApiConfigError()],
  ])('surfaces a %s as an error and never writes a no-image marker', async (_label, error) => {
    fetchThings.mockRejectedValue(error);
    const service = makeService();

    await expect(service.getImage(42, 'micro')).rejects.toBe(error);
    expect(service.hasNoImageMarker(42)).toBe(false);
    expect(fs.existsSync(path.join(tempDir, '42-micro.jpg'))).toBe(false);
  });

  it('a failed CDN download leaves no marker and no files (retry on next request)', async () => {
    cdnFetch.mockImplementation(async () => new Response('nope', { status: 503 }));
    const service = makeService();

    expect(await service.getImage(42, 'micro')).toBeNull();
    expect(service.hasNoImageMarker(42)).toBe(false);
    expect(fs.readdirSync(tempDir)).toEqual([]);
  });

  describe('no-image marker expiry (24 h)', () => {
    const MINUTE_MS = 60 * 1000;
    const DAY_MS = 24 * 60 * MINUTE_MS;

    function writeMarker(bggId: number, ageMs: number) {
      const marker = path.join(tempDir, `${bggId}-noimage`);
      fs.writeFileSync(marker, '');
      const writtenAt = new Date(Date.now() - ageMs);
      fs.utimesSync(marker, writtenAt, writtenAt);
    }

    it('does not look the image up again while the marker is younger than 24 h', async () => {
      writeMarker(42, DAY_MS - MINUTE_MS);
      const service = makeService();

      expect(await service.getImage(42, 'micro')).toBeNull();
      expect(fetchThings).not.toHaveBeenCalled();
    });

    it('fetches the image once the marker is older than 24 h', async () => {
      writeMarker(42, DAY_MS + MINUTE_MS);
      const service = makeService();

      expect(await service.getImage(42, 'micro')).toBe(path.join(tempDir, '42-micro.jpg'));
    });

    it('starts a new 24 h period when BGG still has no image', async () => {
      writeMarker(42, DAY_MS + MINUTE_MS);
      fetchThings.mockImplementation(async (ids) => okResult(ids, (id) => xmlItem(id, {})));
      const service = makeService();

      expect(await service.getImage(42, 'micro')).toBeNull();
      expect(await service.getImage(42, 'micro')).toBeNull();
      expect(fetchThings).toHaveBeenCalledTimes(1);
    });
  });

  describe('clearNoImageMarkers', () => {
    it('deletes all no-image markers, returns their count and keeps every other file', () => {
      const kept = ['42-micro.jpg', '42-square200.jpg', 'notes-noimage', '7-noimage.bak'];
      for (const name of ['7-noimage', '1234-noimage', ...kept]) {
        fs.writeFileSync(path.join(tempDir, name), '');
      }

      expect(makeService().clearNoImageMarkers()).toBe(2);
      expect(fs.readdirSync(tempDir).sort()).toEqual([...kept].sort());
    });

    it('returns 0 when there are no markers', () => {
      expect(makeService().clearNoImageMarkers()).toBe(0);
    });

    it('lets the next request fetch the image again', async () => {
      fs.writeFileSync(path.join(tempDir, '42-noimage'), '');
      const service = makeService();
      expect(await service.getImage(42, 'micro')).toBeNull();

      service.clearNoImageMarkers();

      expect(await service.getImage(42, 'micro')).toBe(path.join(tempDir, '42-micro.jpg'));
    });
  });
});
