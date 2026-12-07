/**
 * Event data is only reachable with the event token that guests get for the
 * Kennwort, and a token only opens its own event.
 */
import { AddressInfo } from 'net';
import { createServer, Server } from 'http';
import express from 'express';
import request from 'supertest';
import { prisma } from '../../db/prisma';
import { eventTokenService } from '../../services/event-token.service';
import { SessionService } from '../../services/session.service';
import { sseManager } from '../../services';
import gameRoutes from '../game.routes';
import participantRoutes from '../participant.routes';
import sseRoutes from '../sse.routes';
import statisticsRoutes from '../statistics.routes';
import thumbnailRoutes from '../thumbnail.routes';

const app = express();
app.use(express.json());
app.use('/api/games', gameRoutes);
app.use('/api/participants', participantRoutes);
app.use('/api/sse', sseRoutes);
app.use('/api/statistics', statisticsRoutes);
app.use('/api/thumbnails', thumbnailRoutes);

const run = Date.now();
const accountIds: string[] = [];

async function createEvent(label: string) {
  const owner = await prisma.account.create({
    data: {
      email: `event-access-${label}-${run}@example.com`,
      passwordHash: 'test-hash',
      role: 'account_owner',
      status: 'active',
    },
  });
  accountIds.push(owner.id);
  const event = await prisma.event.create({
    data: {
      name: `Event Access ${label} ${run}`,
      slug: `event-access-${label}-${run}`,
      password: 'test-password',
      status: 'active',
      ownerAccountId: owner.id,
    },
  });
  const guest = await prisma.user.create({ data: { name: `Gast ${label}`, eventId: event.id } });
  const game = await prisma.game.create({
    data: { name: `Spiel ${label}`, eventId: event.id, ownerId: guest.id },
  });
  return {
    event,
    guest,
    game,
    eventToken: eventTokenService.sign(event.id),
    ownerToken: await new SessionService(prisma).createSession(owner.id),
  };
}

type Fixture = Awaited<ReturnType<typeof createEvent>>;
let summer: Fixture;
let winter: Fixture;

beforeAll(async () => {
  summer = await createEvent('sommer');
  winter = await createEvent('winter');
});

afterAll(async () => {
  // Events, guests, games and sessions go with their owner account
  await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
  await prisma.$disconnect();
});

describe('event routes without an event token', () => {
  it.each([
    ['get', '/api/games'],
    ['get', '/api/games/x'],
    ['post', '/api/games'],
    ['post', '/api/games/x/players'],
    ['delete', '/api/games/x/players/y'],
    ['post', '/api/games/x/bringers'],
    ['delete', '/api/games/x/bringers/y'],
    ['post', '/api/games/x/hidden'],
    ['delete', '/api/games/x/hidden/y'],
    ['delete', '/api/games/x'],
    ['patch', '/api/games/x/prototype'],
    ['get', '/api/participants'],
    ['get', '/api/participants/x'],
    ['post', '/api/participants'],
    ['patch', '/api/participants/x'],
    ['delete', '/api/participants/x'],
    ['get', '/api/statistics'],
    ['get', '/api/statistics/timeline'],
    ['post', '/api/thumbnails/x'],
    ['get', '/api/sse'],
  ] as const)('%s %s answers 401', async (method, path) => {
    const res = await request(app)[method](path).set('x-event-id', summer.event.id);

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('INVALID_EVENT_TOKEN');
  });

  it('does not accept an account login instead', async () => {
    const res = await request(app)
      .get('/api/games')
      .set('Authorization', `Bearer ${summer.ownerToken}`);

    expect(res.status).toBe(401);
  });
});

describe('event routes with an event token', () => {
  it.each(['Authorization', 'x-event-token'])('opens the own event through %s', async (header) => {
    const value = header === 'Authorization' ? `Bearer ${summer.eventToken}` : summer.eventToken;

    const res = await request(app).get('/api/games').set(header, value);

    expect(res.status).toBe(200);
    expect(res.body.games.map((g: { id: string }) => g.id)).toEqual([summer.game.id]);
  });

  it('ignores another event named in the header, query or slug', async () => {
    const res = await request(app)
      .get(`/api/participants?eventId=${winter.event.id}`)
      .set('x-event-token', summer.eventToken)
      .set('x-event-id', winter.event.id)
      .set('x-event-slug', winter.event.slug!);

    expect(res.body.participants.map((p: { id: string }) => p.id)).toEqual([summer.guest.id]);
  });

  it('cannot change another event', async () => {
    const res = await request(app)
      .patch(`/api/participants/${winter.guest.id}`)
      .set('x-event-token', summer.eventToken)
      .set('x-event-id', winter.event.id)
      .send({ name: 'Geändert' });

    expect(res.status).toBe(404);
    const guest = await prisma.user.findUnique({ where: { id: winter.guest.id } });
    expect(guest?.name).toBe('Gast winter');
  });

  it('refuses changes to its event once that is archived', async () => {
    const archived = await createEvent('archiv');
    await prisma.event.update({ where: { id: archived.event.id }, data: { status: 'archived' } });

    const res = await request(app)
      .post('/api/participants')
      .set('x-event-token', archived.eventToken)
      .send({ name: 'Zu spät' });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('EVENT_ARCHIVED');
  });
});

describe('deleting a game of another guest', () => {
  const deleteSummerGame = (gameId: string, accountToken?: string) => {
    const req = request(app)
      .delete(`/api/games/${gameId}`)
      .set('x-event-token', summer.eventToken)
      .set('x-participant-id', 'someone-else');
    return accountToken ? req.set('Authorization', `Bearer ${accountToken}`) : req;
  };

  const addGame = (name: string) =>
    prisma.game.create({ data: { name, eventId: summer.event.id, ownerId: summer.guest.id } });

  it('is refused for a guest and for the organizer of another event', async () => {
    const game = await addGame('Bleibt');

    expect((await deleteSummerGame(game.id)).status).toBe(403);
    expect((await deleteSummerGame(game.id, winter.ownerToken)).status).toBe(403);
    expect(await prisma.game.count({ where: { id: game.id } })).toBe(1);

    await prisma.game.delete({ where: { id: game.id } });
  });

  it('works for the organizer with event token and account login', async () => {
    const game = await addGame('Kann weg');

    const res = await deleteSummerGame(game.id, summer.ownerToken);

    expect(res.status).toBe(200);
    expect(await prisma.game.count({ where: { id: game.id } })).toBe(0);
  });
});

describe('live updates', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    sseManager.clearClients();
  });

  const openStream = async (token: string) => {
    const abort = new AbortController();
    const res = await fetch(`${baseUrl}/api/sse?token=${token}`, { signal: abort.signal });
    const reader = res.body!.getReader();
    const next = async () => new TextDecoder().decode((await reader.read()).value);
    expect(await next()).toContain('"type":"connected"');
    return { next, close: () => abort.abort() };
  };

  it('only go to guests of the same event', async () => {
    const summerStream = await openStream(summer.eventToken);
    const winterStream = await openStream(winter.eventToken);

    for (const { eventToken, game, guest } of [summer, winter]) {
      const res = await request(app)
        .post(`/api/games/${game.id}/players`)
        .set('x-event-token', eventToken)
        .send({ participantId: guest.id });
      expect(res.status).toBe(200);
    }

    // The winter stream would get the earlier summer message first if it leaked
    expect(await winterStream.next()).toContain(winter.game.id);
    expect(await summerStream.next()).toContain(summer.game.id);

    summerStream.close();
    winterStream.close();
  });
});
