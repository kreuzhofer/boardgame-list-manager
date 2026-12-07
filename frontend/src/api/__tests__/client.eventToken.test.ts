import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gamesApi, setActiveEventSlug, setEventToken, setToken, thumbnailsApi } from '../client';

const fetchMock = vi.fn<typeof fetch>();
const sentRequest = () => fetchMock.mock.calls[0][1]!;
const sentHeaders = () => new Headers(sentRequest().headers);

describe('event token on API requests', () => {
  beforeEach(() => {
    localStorage.clear();
    fetchMock.mockReset();
    fetchMock.mockImplementation(async () => new Response('{}'));
    vi.stubGlobal('fetch', fetchMock);
    setActiveEventSlug('sommer');
    setEventToken('event-token', 'sommer');
    setToken('account-token');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setActiveEventSlug(undefined);
    localStorage.clear();
  });

  it('sends only the event token for a guest action', async () => {
    await gamesApi.getAll();

    expect(sentHeaders().get('x-event-token')).toBe('event-token');
    expect(sentHeaders().has('Authorization')).toBe(false);
  });

  it('sends event token and account login when an organizer deletes a game', async () => {
    await gamesApi.delete('game-1', 'guest-1', true);

    expect(sentHeaders().get('x-event-token')).toBe('event-token');
    expect(sentHeaders().get('Authorization')).toBe('Bearer account-token');
    expect(sentHeaders().get('x-participant-id')).toBe('guest-1');
  });

  it('sends the event token with an image upload and leaves the content type to the browser', async () => {
    const file = new File(['x'], 'bild.png', { type: 'image/png' });

    await thumbnailsApi.upload('game-1', file, 'guest-1');

    expect(sentHeaders().get('x-event-token')).toBe('event-token');
    expect(sentHeaders().get('x-participant-id')).toBe('guest-1');
    expect(sentHeaders().has('Content-Type')).toBe(false);
    expect((sentRequest().body as FormData).get('thumbnail')).toBeInstanceOf(File);
  });

  it('keeps the message of the server when an upload is refused', async () => {
    fetchMock.mockImplementation(
      async () =>
        new Response(JSON.stringify({ error: { code: 'FILE_TOO_LARGE', message: 'Datei zu groß.' } }), {
          status: 400,
        }),
    );

    await expect(thumbnailsApi.upload('game-1', new File([], 'x'), 'guest-1')).rejects.toMatchObject({
      code: 'FILE_TOO_LARGE',
      message: 'Datei zu groß.',
    });
  });
});
