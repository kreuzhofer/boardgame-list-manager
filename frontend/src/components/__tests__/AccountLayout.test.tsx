import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { AccountLayout } from '../AccountLayout';

const mockUseAuth = vi.fn();
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

const logout = vi.fn();

function CurrentPath() {
  return <p data-testid="path">{useLocation().pathname}</p>;
}

function renderLayout(role: string, path = '/events') {
  mockUseAuth.mockReturnValue({ account: { id: 'a1', role }, logout });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AccountLayout>
        <CurrentPath />
      </AccountLayout>
    </MemoryRouter>
  );
}

const menuButton = () => screen.getByRole('button', { name: 'Menü' });
const mobileMenu = () => screen.getByRole('navigation', { name: 'Mobiles Menü' });
const queryMobileMenu = () => screen.queryByRole('navigation', { name: 'Mobiles Menü' });

describe('AccountLayout mobile menu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('is closed until the menu button is pressed, and closes on a second press', () => {
    renderLayout('account_owner');
    expect(menuButton()).toHaveAttribute('aria-expanded', 'false');
    expect(queryMobileMenu()).not.toBeInTheDocument();

    fireEvent.click(menuButton());
    expect(menuButton()).toHaveAttribute('aria-expanded', 'true');
    expect(menuButton()).toHaveAttribute('aria-controls', mobileMenu().id);

    fireEvent.click(menuButton());
    expect(queryMobileMenu()).not.toBeInTheDocument();
  });

  it.each([
    ['admin', ['Meine Events', 'Meine Treffs', 'Admin', 'Profil']],
    ['account_owner', ['Meine Events', 'Meine Treffs', 'Profil']],
    ['player', ['Meine Treffs', 'Profil']],
  ])('shows the entries for %s', (role, labels) => {
    renderLayout(role);
    fireEvent.click(menuButton());

    const links = within(mobileMenu()).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(labels);
  });

  it('marks the current page', () => {
    renderLayout('account_owner', '/profile');
    fireEvent.click(menuButton());

    const menu = within(mobileMenu());
    expect(menu.getByRole('link', { name: 'Profil' })).toHaveAttribute('aria-current', 'page');
    expect(menu.getByRole('link', { name: 'Meine Events' })).not.toHaveAttribute('aria-current');
  });

  it('navigates and closes when an entry is chosen', () => {
    renderLayout('account_owner');
    fireEvent.click(menuButton());
    fireEvent.click(within(mobileMenu()).getByRole('link', { name: 'Profil' }));

    expect(screen.getByTestId('path')).toHaveTextContent('/profile');
    expect(queryMobileMenu()).not.toBeInTheDocument();
  });

  it('logs out and returns to the start page', () => {
    renderLayout('account_owner');
    fireEvent.click(menuButton());
    fireEvent.click(within(mobileMenu()).getByRole('button', { name: 'Abmelden' }));

    expect(logout).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('path').textContent).toBe('/');
  });

  it('closes on Escape and gives focus back to the menu button', () => {
    renderLayout('account_owner');
    fireEvent.click(menuButton());
    within(mobileMenu()).getByRole('link', { name: 'Profil' }).focus();
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(queryMobileMenu()).not.toBeInTheDocument();
    expect(menuButton()).toHaveFocus();
  });

  it('closes when tapping outside, but not when tapping inside', () => {
    renderLayout('account_owner');
    fireEvent.click(menuButton());

    fireEvent.pointerDown(mobileMenu());
    expect(mobileMenu()).toBeInTheDocument();

    fireEvent.pointerDown(screen.getByTestId('path'));
    expect(queryMobileMenu()).not.toBeInTheDocument();
  });
});

describe('AccountLayout for visitors who are not logged in', () => {
  function renderPublicPage(auth: { account: null; isLoading: boolean }) {
    mockUseAuth.mockReturnValue({ ...auth, logout });
    return render(
      <MemoryRouter initialEntries={['/impressum']}>
        <AccountLayout>
          <CurrentPath />
        </AccountLayout>
      </MemoryRouter>
    );
  }

  it('offers only the login', () => {
    renderPublicPage({ account: null, isLoading: false });

    expect(screen.getByRole('link', { name: 'Anmelden' })).toHaveAttribute('href', '/login');
    expect(screen.queryByText('Abmelden')).not.toBeInTheDocument();
    expect(screen.queryByText('Profil')).not.toBeInTheDocument();
    expect(screen.queryByText('Meine Treffs')).not.toBeInTheDocument();
    expect(screen.queryByText('Organisator')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Menü' })).not.toBeInTheDocument();
  });

  it('shows neither login nor menu while the login state is still loading', () => {
    renderPublicPage({ account: null, isLoading: true });

    expect(screen.queryByText('Anmelden')).not.toBeInTheDocument();
    expect(screen.queryByText('Abmelden')).not.toBeInTheDocument();
  });
});
