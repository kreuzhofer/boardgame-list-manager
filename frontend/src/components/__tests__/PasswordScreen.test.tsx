import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PasswordScreen } from '../PasswordScreen';
import { ApiError, authApi } from '../../api/client';

describe('PasswordScreen', () => {
  const onAuthenticated = vi.fn();

  beforeEach(() => {
    vi.restoreAllMocks();
    onAuthenticated.mockReset();
    render(
      <MemoryRouter>
        <PasswordScreen slug="treff-1" eventName="Spieleabend Mai" onAuthenticated={onAuthenticated} />
      </MemoryRouter>
    );
  });

  function submit(password: string) {
    fireEvent.change(screen.getByLabelText('Kennwort'), { target: { value: password } });
    fireEvent.click(screen.getByRole('button', { name: 'Zum Treff' }));
  }

  it('shows the event name and the brand lockup linking to the start page', () => {
    expect(screen.getByRole('heading', { level: 1, name: 'Spieleabend Mai' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Brettspieltreff/ })).toHaveAttribute('href', '/');
  });

  it('focuses the password field so participants can type right away', () => {
    expect(screen.getByLabelText('Kennwort')).toHaveFocus();
  });

  it('toggles password visibility', () => {
    const input = screen.getByLabelText('Kennwort') as HTMLInputElement;
    expect(input.type).toBe('password');

    fireEvent.click(screen.getByRole('button', { name: 'Kennwort anzeigen' }));
    expect(input.type).toBe('text');

    fireEvent.click(screen.getByRole('button', { name: 'Kennwort verbergen' }));
    expect(input.type).toBe('password');
  });

  it('asks for the password when the field is empty', () => {
    const verify = vi.spyOn(authApi, 'verify');
    submit('  ');
    expect(screen.getByRole('alert')).toHaveTextContent('Bitte das Kennwort des Treffs eingeben.');
    expect(verify).not.toHaveBeenCalled();
  });

  it('passes token and participant on after a correct password', async () => {
    const participant = { id: 'p1', name: 'Lena' };
    const verify = vi
      .spyOn(authApi, 'verify')
      .mockResolvedValue({ success: true, token: 'event-token', participant });
    submit('richtig');

    await waitFor(() => expect(onAuthenticated).toHaveBeenCalledWith('event-token', participant));
    expect(verify).toHaveBeenCalledWith('richtig', 'treff-1');
  });

  // Goes through the real API client: the server's 401 body must end up as
  // a friendly message, not as "HTTP 401: Unauthorized".
  it('explains a wrong password in plain German', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ success: false, error: 'INVALID_PASSWORD', message: 'Falsches Passwort' }),
        { status: 401, statusText: 'Unauthorized' }
      )
    );
    submit('falsch');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Das Kennwort stimmt nicht. Bitte versuche es noch einmal.'
    );
    expect(onAuthenticated).not.toHaveBeenCalled();
  });

  it.each([
    ['an HTTP error without a message', new ApiError('HTTP 502: Bad Gateway', 'HTTP_ERROR')],
    ['a network failure', new TypeError('Failed to fetch')],
  ])('shows no technical details for %s', async (_label, error) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(authApi, 'verify').mockRejectedValue(error);
    submit('egal');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /^Die Anmeldung hat gerade nicht geklappt\. Bitte versuche es später noch einmal\.$/
    );
  });
});
