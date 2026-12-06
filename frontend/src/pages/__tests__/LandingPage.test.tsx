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
    expect(screen.getByText(/über 180\.000 Einträgen/)).toBeInTheDocument();
  });

  it('uses "Spieleabend" consistently', () => {
    expect(
      screen.getByRole('heading', { name: 'Bereit für den nächsten Spieleabend?' })
    ).toBeInTheDocument();
  });
});
