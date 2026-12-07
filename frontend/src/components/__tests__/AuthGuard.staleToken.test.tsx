/**
 * The server can refuse an event token that has not expired yet, for example
 * after JWT_SECRET was changed. The guest then has to enter the Kennwort again.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { gamesApi, getEventToken, setActiveEventSlug, setEventToken } from '../../api/client';
import { AuthGuard } from '../AuthGuard';

vi.mock('../PasswordScreen', () => ({
  PasswordScreen: () => <div data-testid="password-screen" />,
}));

const makeToken = (id: string) =>
  `h.${btoa(JSON.stringify({ eventId: id, type: 'event', exp: Date.now() / 1000 + 3600 }))}.s`;

const respond = (status: number, error: string) =>
  new Response(JSON.stringify({ error, message: 'Nein' }), { status });

const renderGuard = (slug: string) =>
  render(
    <AuthGuard slug={slug}>
      <div data-testid="protected" />
    </AuthGuard>,
  );

describe('AuthGuard when the server refuses the event token', () => {
  beforeEach(() => {
    localStorage.clear();
    setActiveEventSlug('sommer');
    setEventToken(makeToken('sommer'), 'sommer');
    setEventToken(makeToken('winter'), 'winter');
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    setActiveEventSlug(undefined);
    localStorage.clear();
  });

  it('asks for the Kennwort again and drops only this event token', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => respond(401, 'INVALID_EVENT_TOKEN')));
    renderGuard('sommer');
    expect(screen.getByTestId('protected')).toBeInTheDocument();

    await act(async () => {
      await expect(gamesApi.getAll()).rejects.toThrow();
    });

    expect(screen.getByTestId('password-screen')).toBeInTheDocument();
    expect(getEventToken('sommer')).toBeNull();
    expect(getEventToken('winter')).not.toBeNull();
  });

  it('keeps the guest signed in on any other 401', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => respond(401, 'UNAUTHORIZED')));
    renderGuard('sommer');

    await act(async () => {
      await expect(gamesApi.getAll()).rejects.toThrow();
    });

    expect(screen.getByTestId('protected')).toBeInTheDocument();
  });

  it('keeps a newer token when a late answer refuses the old one', async () => {
    const newToken = makeToken('sommer-neu');
    vi.stubGlobal('fetch', vi.fn(async () => {
      setEventToken(newToken, 'sommer');
      return respond(401, 'INVALID_EVENT_TOKEN');
    }));
    renderGuard('sommer');

    await act(async () => {
      await expect(gamesApi.getAll()).rejects.toThrow();
    });

    expect(getEventToken('sommer')).toBe(newToken);
    expect(screen.getByTestId('protected')).toBeInTheDocument();
  });
});
