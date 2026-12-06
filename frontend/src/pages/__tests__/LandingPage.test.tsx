import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LandingPage } from '../LandingPage';

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: false, account: null }),
}));

describe('LandingPage', () => {
  beforeEach(() => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );
  });

  it('scrolls to the explanation from "So funktioniert’s" instead of promising a demo', () => {
    const scrollIntoView = vi.fn();
    document.getElementById('features')!.scrollIntoView = scrollIntoView;

    fireEvent.click(screen.getByRole('button', { name: 'So funktioniert’s' }));

    expect(scrollIntoView).toHaveBeenCalled();
    expect(screen.queryByText(/demo/i)).not.toBeInTheDocument();
  });

  it('states the current size of the BGG catalogue', () => {
    expect(screen.getByText(/über 180\.000 Spiele/i)).toBeInTheDocument();
  });

  it('uses "Spieleabend" consistently', () => {
    expect(
      screen.getByRole('heading', { name: 'Bereit für den nächsten Spieleabend?' })
    ).toBeInTheDocument();
  });

  it('shows the app itself: search results, statistics and the print list', () => {
    expect(screen.getByText('Von BoardGameGeek')).toBeInTheDocument();
    expect(screen.getByText('Cascadia Junior')).toBeInTheDocument();
    expect(screen.getByText('Beliebteste Spiele')).toBeInTheDocument();
    expect(screen.getByText('Mitgebrachte Spiele')).toBeInTheDocument();
  });

  it('keeps look-only app snippets out of the tab order and describes them', () => {
    const snippet = screen.getByText('Cascadia Junior').closest('[inert]');
    expect(snippet).not.toBeNull();
    expect(snippet!.closest('figure')!.querySelector('figcaption')).toHaveTextContent(/Suche/);
  });

  it('uses no emoji as icons', () => {
    expect(document.body.textContent).not.toMatch(/\p{Emoji_Presentation}/u);
  });

  it('offers one donation button without a fixed amount', () => {
    expect(screen.getByRole('link', { name: 'Einen Kaffee spendieren' })).toHaveAttribute(
      'href',
      'https://www.buymeacoffee.com/kreuzhofer'
    );
    expect(document.body.textContent).not.toContain('€');
  });
});
