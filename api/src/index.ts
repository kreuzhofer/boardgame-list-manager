import express from 'express';
import cors from 'cors';
import * as path from 'path';
import accountRoutes from './routes/account.routes';
import authRoutes from './routes/auth.routes';
import bggRoutes from './routes/bgg.routes';
import gameRoutes from './routes/game.routes';
import sessionRoutes from './routes/session.routes';
import adminSseRoutes from './routes/adminSse.routes';
import sseRoutes from './routes/sse.routes';
import statisticsRoutes from './routes/statistics.routes';
import thumbnailRoutes from './routes/thumbnail.routes';
import participantRoutes from './routes/participant.routes';
import eventRoutes from './routes/event.routes';
import webhookRoutes from './routes/webhook.routes';
import donationRoutes from './routes/donation.routes';
import magicLinkRoutes from './routes/magicLink.routes';
import { rejectStaleEventToken } from './middleware/event-auth.middleware';
import { bggCache } from './services';
import { config } from './config';
import { prisma } from './db/prisma';
import { ensureDefaultAdmin, InsecureDefaultAdminError } from './services/defaultAdmin.service';
import { eventService } from './services/event.service';
import { initEmailService, isSmtpReady } from './services/email.service';

// Surface async failures that escape route handlers. Without these, a
// rejected promise can terminate the process on newer Node versions
// with no stack trace in the logs — exactly the silent-crash pattern
// we hit in prod when the BGG cache loader OOM'd.
process.on('unhandledRejection', (err) => {
  console.error('[unhandledRejection]', err);
});
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err);
});

const app = express();
const PORT = config.server.port;

// Middleware
// CORS configuration - uses CORS_ORIGIN from env, supports comma-separated origins
const corsOrigins = config.server.corsOrigin.split(',').map(o => o.trim());
app.use(cors({
  origin: corsOrigins.length === 1 ? corsOrigins[0] : corsOrigins,
  credentials: true,
}));
// Capture the raw request body alongside parsed JSON so webhook handlers
// can verify HMAC signatures over the unmodified bytes.
app.use(express.json({
  verify: (req, _res, buf) => {
    (req as unknown as { rawBody?: Buffer }).rawBody = buf;
  },
}));

// Request logging for debugging
app.use((req, _res, next) => {
  console.log(`${new Date().toISOString()} ${req.method} ${req.url} from ${req.headers.origin || 'no-origin'}`);
  next();
});

// Routes
app.use('/api/accounts', accountRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/auth', magicLinkRoutes);
app.use('/api/bgg', bggRoutes);
app.use('/api/sse/admin', adminSseRoutes);
app.use('/api/sse', sseRoutes);
app.use('/api/games', rejectStaleEventToken, gameRoutes);
app.use('/api/sessions', sessionRoutes);
app.use('/api/statistics', rejectStaleEventToken, statisticsRoutes);
app.use('/api/thumbnails', rejectStaleEventToken, thumbnailRoutes);
app.use('/api/participants', rejectStaleEventToken, participantRoutes);
app.use('/api/users', rejectStaleEventToken, participantRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/webhooks', webhookRoutes);
app.use('/api/donations', donationRoutes);

// Health check endpoint - includes BGG cache status for debugging
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    bggCache: {
      loaded: bggCache.isLoaded(),
      dataSource: bggCache.getDataSource(),
      gameCount: bggCache.getCount(),
    },
    smtpReady: isSmtpReady(),
  });
});

// Initialize BGG cache at startup
const initializeBggCache = async () => {
  const csvPath = path.join(__dirname, '..', 'data', 'boardgames_ranks.csv');
  console.log(`Loading BGG data from: ${csvPath}`);
  await bggCache.initialize(csvPath);
};

const initializeSystem = async () => {
  const adminId = await ensureDefaultAdmin(prisma, {
    email: config.admin.defaultEmail,
    password: config.admin.defaultPassword,
    isProduction: config.isProduction,
  });
  const defaultEventId = await eventService.ensureDefaultEvent(adminId);
  await eventService.backfillDefaultEvent(defaultEventId);
  await eventService.backfillSlugs();
  // Reap any events whose 30-day soft-delete grace has elapsed.
  // Lazy sweep on `getEventsForOwner` covers steady-state usage; this
  // boot sweep handles long-idle deployments where no owner has
  // listed their events recently.
  const purge = await eventService.purgeExpiredDeletedEvents().catch((err) => {
    console.error('[bootstrap] Initial purge failed:', err);
    return { purged: 0 };
  });
  if (purge.purged > 0) {
    console.log(`[bootstrap] Purged ${purge.purged} expired deleted events`);
  }
};

// Start server
Promise.all([initializeSystem(), initializeBggCache(), initEmailService()])
  .then(() => {
    app.listen(PORT, () => {
      console.log(`API server running on port ${PORT}`);
    });
  })
  .catch((error) => {
    console.error('Failed to initialize system:', error);
    // A wrong setting does not fix itself: stop instead of running without an admin.
    if (error instanceof InsecureDefaultAdminError) {
      process.exit(1);
    }
    // Start server anyway - graceful degradation
    app.listen(PORT, () => {
      console.log(`API server running on port ${PORT} (bootstrap failed)`);
    });
  });


export default app;
