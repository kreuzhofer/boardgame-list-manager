/**
 * DELETE /api/bgg/image-markers: admin-only reset of the "no image" markers.
 * Runs the real auth middleware on top of mocked session/account lookups.
 */

import express from 'express';
import request from 'supertest';

const mockValidateToken = jest.fn();
jest.mock('../../services/session.service', () => ({
  SessionService: jest.fn().mockImplementation(() => ({
    validateToken: (...args: unknown[]) => mockValidateToken(...args),
  })),
}));

const mockGetById = jest.fn();
jest.mock('../../services/account.service', () => ({
  AccountService: jest.fn().mockImplementation(() => ({
    getById: (...args: unknown[]) => mockGetById(...args),
  })),
}));

const mockClearNoImageMarkers = jest.fn();
jest.mock('../../services', () => ({
  bggService: {},
  bggImageService: { clearNoImageMarkers: () => mockClearNoImageMarkers() },
}));

import bggRoutes from '../bgg.routes';

const app = express();
app.use('/api/bgg', bggRoutes);

function signInAs(role: 'admin' | 'account_owner') {
  mockValidateToken.mockResolvedValue({ accountId: 'acc-1', sessionId: 'sess-1' });
  mockGetById.mockResolvedValue({ id: 'acc-1', role, status: 'active' });
}

const clearMarkers = () =>
  request(app).delete('/api/bgg/image-markers').set('Authorization', 'Bearer test-token');

describe('DELETE /api/bgg/image-markers', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    mockClearNoImageMarkers.mockReturnValue(3);
  });

  it('returns the number of cleared markers to an admin', async () => {
    signInAs('admin');

    const response = await clearMarkers();

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ cleared: 3 });
  });

  it('rejects requests without a token and clears nothing', async () => {
    const response = await request(app).delete('/api/bgg/image-markers');

    expect(response.status).toBe(401);
    expect(mockClearNoImageMarkers).not.toHaveBeenCalled();
  });

  it('rejects non-admin accounts and clears nothing', async () => {
    signInAs('account_owner');

    const response = await clearMarkers();

    expect(response.status).toBe(403);
    expect(mockClearNoImageMarkers).not.toHaveBeenCalled();
  });

  it('returns 500 when the cache directory cannot be changed', async () => {
    signInAs('admin');
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockClearNoImageMarkers.mockImplementation(() => {
      throw new Error('EACCES');
    });

    const response = await clearMarkers();

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('INTERNAL_ERROR');
  });
});
