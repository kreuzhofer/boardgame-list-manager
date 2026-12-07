import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { config } from '../../config';
import { eventTokenService } from '../../services/event-token.service';
import { rejectStaleEventToken } from '../event-auth.middleware';

const app = express();
app.get('/', rejectStaleEventToken, (_req, res) => res.json({ reached: true }));

const get = (token?: string) => {
  const req = request(app).get('/');
  return token === undefined ? req : req.set('Authorization', `Bearer ${token}`);
};

describe('rejectStaleEventToken', () => {
  it.each([
    ['signed with an old secret', () => jwt.sign({ eventId: 'e1', type: 'event' }, 'old-secret')],
    [
      'expired',
      () => jwt.sign({ eventId: 'e1', type: 'event' }, config.jwt.secret, { expiresIn: -10 }),
    ],
  ])('answers 401 for an event token that is %s', async (_label, makeToken) => {
    const res = await get(makeToken());

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('INVALID_EVENT_TOKEN');
  });

  it.each([
    ['a valid event token', () => eventTokenService.sign('e1')],
    ['no token', () => undefined],
    ['an account token', () => jwt.sign({ accountId: 'a1' }, config.jwt.secret)],
  ])('lets a request with %s through', async (_label, makeToken) => {
    const res = await get(makeToken());

    expect(res.status).toBe(200);
  });
});
