/**
 * Error mapping of the enrichment routes for BGG XML API failures.
 * Auth middleware is stubbed out: authorization is covered elsewhere,
 * this file is only about response codes/shapes.
 */

import express from 'express';
import request from 'supertest';
import bggRoutes from '../bgg.routes';
import { bggEnrichmentService } from '../../services/bggEnrichmentService';
import {
  BggApiAuthError,
  BggApiConfigError,
  BggApiError,
  BggItemNotFoundError,
} from '../../services/bggXmlApiClient';

jest.mock('../../middleware/auth.middleware', () => ({
  requireAuth: (_req: unknown, _res: unknown, next: () => void) => next(),
  requireAdmin: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

jest.mock('../../services/bggEnrichmentService', () => ({
  bggEnrichmentService: {
    startBulkEnrichment: jest.fn(),
    getBulkStatus: jest.fn(),
    enrichGame: jest.fn(),
    stopBulkEnrichment: jest.fn(),
  },
}));

jest.mock('../../lib/prisma', () => ({
  prisma: { bggGame: { findUnique: jest.fn() } },
}));

const app = express();
app.use(express.json());
app.use('/api/bgg', bggRoutes);

const enrichGame = bggEnrichmentService.enrichGame as jest.Mock;
const startBulk = bggEnrichmentService.startBulkEnrichment as jest.Mock;

describe('BGG enrichment routes: XML API error mapping', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('POST /api/bgg/enrich/:bggId', () => {
    it.each([
      [new BggItemNotFoundError(123), 404, 'BGG_ITEM_NOT_FOUND'],
      [new BggApiConfigError(), 503, 'BGG_API_NOT_CONFIGURED'],
      [new BggApiAuthError('BGG API rejected the request (HTTP 401) - BGG_API_TOKEN is invalid or expired', 401), 503, 'BGG_API_AUTH_FAILED'],
      [new BggApiError('BGG API request failed after 4 attempts: HTTP 503', 503, true), 503, 'BGG_API_ERROR'],
    ])('%s → %i %s', async (error, status, code) => {
      enrichGame.mockRejectedValue(error);

      const response = await request(app).post('/api/bgg/enrich/123');

      expect(response.status).toBe(status);
      expect(response.body.error.code).toBe(code);
      expect(typeof response.body.error.message).toBe('string');
      expect(response.body.error.message.length).toBeGreaterThan(0);
    });

    it('still maps an unknown local game to GAME_NOT_FOUND', async () => {
      enrichGame.mockRejectedValue(new Error('Game with BGG ID 123 not found'));

      const response = await request(app).post('/api/bgg/enrich/123');

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('GAME_NOT_FOUND');
    });
  });

  describe('POST /api/bgg/enrich', () => {
    it('returns 503 BGG_API_NOT_CONFIGURED when the token is missing', async () => {
      startBulk.mockRejectedValue(new BggApiConfigError());

      const response = await request(app).post('/api/bgg/enrich').send({ onlyReferenced: true });

      expect(response.status).toBe(503);
      expect(response.body.error.code).toBe('BGG_API_NOT_CONFIGURED');
    });

    it('returns 202 when started', async () => {
      startBulk.mockResolvedValue({ started: true, message: 'Bulk enrichment started' });

      const response = await request(app).post('/api/bgg/enrich').send({ onlyReferenced: true });

      expect(response.status).toBe(202);
      expect(startBulk).toHaveBeenCalledWith({ force: false, onlyReferenced: true, source: 'bgg' });
    });
  });
});
