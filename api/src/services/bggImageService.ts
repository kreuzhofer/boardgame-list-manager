/**
 * BggImageService - Service for fetching and caching BGG game thumbnails
 * 
 * Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.8, 9.3, 9.4, 9.5
 * 
 * Image URLs come from the BGG XML API2 (`<image>` / `<thumbnail>`):
 * from the stored `raw_xml_item` of the bgg_games row when present (no
 * request), otherwise via a batched `thing` lookup through the shared,
 * rate-limited XML API client. The image itself is downloaded directly
 * from the BGG image CDN, resized/cropped to the two cached sizes and
 * stored locally as JPEG for maximum compatibility.
 */

import * as fs from 'fs';
import * as path from 'path';
import sharp from 'sharp';
import { config } from '../config';
import { prisma } from '../lib/prisma';
import { createBggFetchQueue, BggFetchQueue } from './bggFetchQueue';
import { BggThingBatcher } from './bggThingBatcher';
import {
  bggXmlApiClient,
  BggApiAuthError,
  BggApiConfigError,
  BggItemNotFoundError,
  BggXmlItem,
} from './bggXmlApiClient';

export type ImageSize = 'micro' | 'square200';

/** Square edge length in px of each cached size (BGG's former micro / square200 crops). */
const IMAGE_DIMENSIONS: Record<ImageSize, number> = { micro: 64, square200: 200 };

/** How long a no-image marker suppresses new lookups, counted from its mtime. */
const NO_IMAGE_MARKER_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Pick the download URL from an XML item: the full image (best quality for
 * the 200x200 crop), else the small thumbnail (fit-in 200x150). Null when
 * BGG has no image for the game.
 */
export function selectImageUrl(item: BggXmlItem): string | null {
  for (const key of ['image', 'thumbnail'] as const) {
    const v = item[key];
    if (typeof v === 'string' && /^https?:\/\//.test(v.trim())) return v.trim();
  }
  return null;
}

/** Errors that mean the BGG API is unusable right now (bad/missing token): never cache as "no image". */
function isFatalBggApiError(error: unknown): boolean {
  return error instanceof BggApiAuthError || error instanceof BggApiConfigError;
}

const defaultThingBatcher = new BggThingBatcher(bggXmlApiClient);

/**
 * BggImageService class
 * 
 * Manages fetching, caching, and serving BGG game thumbnails.
 */
class BggImageService {
  private cacheDir: string;
  private fetchQueue: BggFetchQueue;
  private scrapeEnabled: boolean;
  private initialized: boolean = false;

  constructor(
    customCacheDir?: string,
    private readonly thingBatcher: BggThingBatcher = defaultThingBatcher,
  ) {
    this.cacheDir = customCacheDir || config.bggImages.cacheDir;
    this.scrapeEnabled = config.bggImages.scrapeEnabled;
    
    // Create the fetch queue with our fetch function
    this.fetchQueue = createBggFetchQueue(this.fetchAndCacheImages.bind(this));
  }

  /**
   * Initialize the service (create cache directory)
   * Called lazily on first use to avoid issues during import
   */
  private ensureInitialized(): void {
    if (this.initialized) return;
    this.ensureCacheDir();
    this.initialized = true;
  }

  /**
   * Ensure the cache directory exists
   */
  private ensureCacheDir(): void {
    try {
      if (!fs.existsSync(this.cacheDir)) {
        fs.mkdirSync(this.cacheDir, { recursive: true });
      }
    } catch (error) {
      // Log but don't throw - directory might be created later
      console.warn(`[BggImageService] Could not create cache directory: ${this.cacheDir}`, error);
    }
  }

  /**
   * Get the file path for a cached image
   * Requirement 1.6: Files named using pattern {bggId}-{size}.jpg
   */
  private getImagePath(bggId: number, size: ImageSize): string {
    return path.join(this.cacheDir, `${bggId}-${size}.jpg`);
  }

  /**
   * Get the path for the no-image marker file
   * Requirement 9.5: Marker file for games without images
   */
  private getNoImageMarkerPath(bggId: number): string {
    return path.join(this.cacheDir, `${bggId}-noimage`);
  }

  /**
   * Get the content type for cached images (always JPEG)
   */
  getContentType(_bggId: number): string {
    return 'image/jpeg';
  }

  /**
   * Check if images are cached for a BGG game
   * Requirement 1.1: Check if image file exists in cache directory
   */
  isCached(bggId: number): boolean {
    this.ensureInitialized();
    const microPath = this.getImagePath(bggId, 'micro');
    const square200Path = this.getImagePath(bggId, 'square200');
    return fs.existsSync(microPath) && fs.existsSync(square200Path);
  }

  /**
   * Check if a no-image marker younger than 24 h exists for a BGG game
   * Requirement 9.5: Check marker file to avoid repeated fetch attempts
   */
  hasNoImageMarker(bggId: number): boolean {
    this.ensureInitialized();
    const marker = fs.statSync(this.getNoImageMarkerPath(bggId), { throwIfNoEntry: false });
    return marker !== undefined && Date.now() - marker.mtimeMs < NO_IMAGE_MARKER_TTL_MS;
  }

  /**
   * Get image for a BGG game. Returns cached image or fetches from BGG.
   * 
   * Requirement 1.1: Check if image file exists in cache directory
   * Requirement 1.2: Return cached image immediately if exists
   * Requirement 1.3: Enqueue fetch request if not cached
   * 
   * @param bggId - BoardGameGeek game ID
   * @param size - Image size: 'micro' (64x64) or 'square200' (200x200)
   * @returns Path to cached image file, or null if unavailable
   */
  async getImage(bggId: number, size: ImageSize): Promise<string | null> {
    this.ensureInitialized();
    const imagePath = this.getImagePath(bggId, size);
    
    // Requirement 1.2: Return cached image immediately if exists
    if (fs.existsSync(imagePath)) {
      return imagePath;
    }
    
    // Requirement 9.5: Check no-image marker
    if (this.hasNoImageMarker(bggId)) {
      return null;
    }
    
    // Check if scraping is enabled
    if (!this.scrapeEnabled) {
      return null;
    }
    
    // Requirement 1.3: Enqueue fetch request
    try {
      await this.fetchQueue.enqueue(bggId);
      
      // After fetch, check if image now exists
      if (fs.existsSync(imagePath)) {
        return imagePath;
      }
      
      return null;
    } catch (error) {
      // A broken/missing token is not "image unavailable": surface it so
      // the endpoint answers 503 and nothing gets cached.
      if (isFatalBggApiError(error)) {
        console.error(`[BggImageService] BGG API unusable for BGG ID ${bggId}: ${(error as Error).message}`);
        throw error;
      }
      // Requirement 9.3: Log error for monitoring
      console.error(`[BggImageService] Failed to fetch image for BGG ID ${bggId}:`, error);
      // Requirement 9.4: Allow retry on next request (don't cache failure)
      return null;
    }
  }

  /**
   * Fetch and cache images for a BGG game
   * This is the function passed to the fetch queue
   *
   * Requirement 1.5: Produce BOTH micro and square200 images
   */
  private async fetchAndCacheImages(bggId: number): Promise<void> {
    const item = await this.resolveXmlItem(bggId);
    const url = selectImageUrl(item);

    if (!url) {
      // Requirement 9.5: Create marker file for games without images
      this.createNoImageMarker(bggId);
      throw new Error(`No images found for BGG ID ${bggId}`);
    }

    const source = await this.downloadImage(url);
    // Render both sizes before writing either, so a failure leaves no
    // half-populated cache entry.
    const [micro, square200] = await Promise.all([
      this.toSquareJpeg(source, IMAGE_DIMENSIONS.micro),
      this.toSquareJpeg(source, IMAGE_DIMENSIONS.square200),
    ]);
    fs.writeFileSync(this.getImagePath(bggId, 'micro'), micro);
    fs.writeFileSync(this.getImagePath(bggId, 'square200'), square200);
  }

  /**
   * The game's XML item: stored `raw_xml_item` if present (no BGG request),
   * else a batched lookup through the shared XML API client.
   */
  private async resolveXmlItem(bggId: number): Promise<BggXmlItem> {
    const row = await prisma.bggGame.findUnique({
      where: { id: bggId },
      select: { rawXmlItem: true },
    });
    if (row?.rawXmlItem && typeof row.rawXmlItem === 'object') {
      console.log(`[BggImageService] BGG ID ${bggId}: using stored XML item`);
      return row.rawXmlItem as BggXmlItem;
    }

    console.log(`[BggImageService] BGG ID ${bggId}: looking up image via BGG XML API`);
    const item = await this.thingBatcher.request(bggId);
    if (!item) {
      // Not found on BGG: like a missing page before, no marker (retry later)
      throw new BggItemNotFoundError(bggId);
    }
    return item;
  }

  /**
   * Download an image from the BGG image CDN (cf.geekdo-images.com).
   * Fetched directly: the CDN is not behind the Cloudflare challenge
   * that blocks BGG's HTML pages.
   */
  private async downloadImage(url: string): Promise<Buffer> {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        'Accept': 'image/webp,image/apng,image/*,*/*;q=0.8',
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to download image: ${response.status} ${response.statusText}`);
    }

    return Buffer.from(await response.arrayBuffer());
  }

  /**
   * Center-crop to a square of `edge` px and encode as JPEG. All images
   * are JPEG for maximum browser compatibility (older iOS Safari doesn't
   * support WebP).
   */
  private toSquareJpeg(source: Buffer, edge: number): Promise<Buffer> {
    return sharp(source)
      .resize(edge, edge, { fit: 'cover' })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 85 })
      .toBuffer();
  }

  /**
   * Create a no-image marker file
   * Requirement 9.5: Marker file to avoid repeated fetch attempts
   */
  private createNoImageMarker(bggId: number): void {
    const markerPath = this.getNoImageMarkerPath(bggId);
    fs.writeFileSync(markerPath, '');
  }

  /**
   * Delete all no-image markers so the next request for those games looks
   * the image up again. Cached images are kept. Returns the number deleted.
   */
  clearNoImageMarkers(): number {
    this.ensureInitialized();
    const markers = fs.readdirSync(this.cacheDir).filter((name) => /^\d+-noimage$/.test(name));
    for (const name of markers) {
      fs.rmSync(path.join(this.cacheDir, name), { force: true });
    }
    return markers.length;
  }

  /**
   * Check if a fetch is currently in progress for a BGG ID
   */
  isInFlight(bggId: number): boolean {
    return this.fetchQueue.isInFlight(bggId);
  }

  /**
   * Get the cache directory path (for testing)
   */
  getCacheDir(): string {
    return this.cacheDir;
  }
}

// Export singleton instance
export const bggImageService = new BggImageService();
export { BggImageService };
