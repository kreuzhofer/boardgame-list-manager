import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../../contexts/AuthContext';
import { AccountAuthGuard } from '../AccountAuthGuard';
import { AccountLayout } from '../AccountLayout';
import { accountsApi, getToken, setToken } from '../../api/client';

// Real AuthProvider, guard and router: the guard must not win the race against
// the navigation to the start page.
describe('AccountLayout logout', () => {
  it('leads from a protected page to the start page, not to the login', async () => {
    setToken('stub');
    vi.spyOn(accountsApi, 'getMe').mockResolvedValue({
      account: {
        id: 'a1',
        email: 'a@example.com',
        role: 'account_owner',
        status: 'active',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    } as Awaited<ReturnType<typeof accountsApi.getMe>>);

    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/profile']}>
          <Routes>
            <Route path="/" element={<p>Startseite</p>} />
            <Route path="/login" element={<p>Login</p>} />
            <Route
              path="/profile"
              element={
                <AccountAuthGuard>
                  <AccountLayout>Inhalt</AccountLayout>
                </AccountAuthGuard>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    );

    const logoutButton = await screen.findByRole('button', { name: 'Abmelden' });
    await act(async () => {
      fireEvent.click(logoutButton);
    });

    expect(screen.getByText('Startseite')).toBeInTheDocument();
    expect(screen.queryByText('Login')).not.toBeInTheDocument();
    expect(getToken()).toBeNull();
  });
});
