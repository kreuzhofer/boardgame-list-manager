import dotenv from 'dotenv';
import path from 'path';
import { PUBLIC_DEFAULT_ADMIN_PASSWORD, resolveJwtSecret } from './secrets';

// Load from root .env for local development
dotenv.config({ path: path.resolve(__dirname, '../../../.env'), quiet: true });
// Also try local .env if exists
dotenv.config({ quiet: true });

const BGG_API_MIN_INTERVAL_FLOOR_MS = 1000;

/** Fail fast on a malformed or too-aggressive BGG_API_MIN_INTERVAL_MS. */
function parseMinInterval(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') return 5000;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < BGG_API_MIN_INTERVAL_FLOOR_MS) {
    throw new Error(
      `BGG_API_MIN_INTERVAL_MS must be an integer >= ${BGG_API_MIN_INTERVAL_FLOOR_MS}, got "${raw}"`,
    );
  }
  return value;
}

export const config = {
  isProduction: process.env.NODE_ENV === 'production',
  database: {
    url: process.env.DATABASE_URL || `postgresql://postgres:${process.env.DB_PASSWORD || 'postgres'}@localhost:${process.env.DB_PORT || '5456'}/${process.env.DB_NAME || 'boardgame_event'}`,
  },
  auth: {
    eventPassword: process.env.EVENT_PASSWORD || 'default-password',
  },
  admin: {
    defaultEmail: process.env.DEFAULT_ADMIN_EMAIL || 'admin@example.com',
    defaultPassword: process.env.DEFAULT_ADMIN_PASSWORD || PUBLIC_DEFAULT_ADMIN_PASSWORD,
  },
  jwt: {
    secret: resolveJwtSecret(process.env.JWT_SECRET, process.env.NODE_ENV),
    expiresIn: '7d',
  },
  eventToken: {
    expiresIn: process.env.EVENT_TOKEN_EXPIRY || '7d',
  },
  event: {
    name: process.env.EVENT_NAME || 'Brettspiel-Event',
  },
  server: {
    port: parseInt(process.env.API_PORT || '3006', 10),
    corsOrigin: process.env.CORS_ORIGIN || `http://localhost:${process.env.FRONTEND_PORT || '8086'}`,
  },
  bggImages: {
    scrapeEnabled: process.env.BGG_SCRAPE_ENABLED !== 'false',
    cacheDir: process.env.BGG_IMAGE_CACHE_DIR || '/app/cache/bgg-images',
  },
  bggApi: {
    // Bearer token of a registered BGG XML API2 application. Empty →
    // enrichment/thumbnail lookups fail with an explicit error.
    token: process.env.BGG_API_TOKEN || '',
    // Minimum spacing between request starts to BGG (BGG asks for ~5 s).
    minIntervalMs: parseMinInterval(process.env.BGG_API_MIN_INTERVAL_MS),
  },
  webhooks: {
    // Buy Me a Coffee webhook secret. When set, incoming /api/webhooks/bmc
    // requests are checked for a matching HMAC-SHA256 signature; mismatches
    // are logged but currently still accepted (discovery mode). Once we know
    // the exact header BMC uses, the handler will start rejecting bad sigs.
    bmcSecret: process.env.BMC_WEBHOOK_SECRET || '',
  },
  smtp: {
    // When `host` is empty, the email service runs in console-print mode
    // (dev fallback). All other fields ignored in that case.
    host: process.env.SMTP_HOST || '',
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    secure: process.env.SMTP_SECURE === 'true',  // true on port 465; false on 587 (STARTTLS)
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || 'Brettspieltreff <noreply@brettspieltreff.app>',
    replyTo: process.env.SMTP_REPLY_TO || undefined,
  },
  app: {
    // Public URL the frontend is served from — used to build magic-link
    // URLs in outgoing emails.
    publicUrl: (process.env.APP_PUBLIC_URL || 'http://localhost:8086').replace(/\/$/, ''),
  },
  customThumbnails: {
    cacheDir: process.env.CUSTOM_THUMBNAIL_DIR || '/app/cache/custom-thumbnails',
    maxFileSize: 5 * 1024 * 1024, // 5 MB
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
  },
};
