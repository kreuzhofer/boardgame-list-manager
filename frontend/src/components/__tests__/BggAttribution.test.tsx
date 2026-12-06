import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BggAttribution } from '../BggAttribution';

describe('BggAttribution', () => {
  it('credits BoardGameGeek by name with a link to boardgamegeek.com', () => {
    render(<BggAttribution />);

    const link = screen.getByRole('link', { name: 'BoardGameGeek' });
    expect(link).toHaveAttribute('href', 'https://boardgamegeek.com');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noreferrer');
    expect(screen.getByText(/spieldaten von/i)).toBeInTheDocument();
  });

  it('shows the official "Powered by BGG" logo linked to boardgamegeek.com', () => {
    render(<BggAttribution />);

    const logo = screen.getByRole('img', { name: 'Powered by BGG' });
    expect(logo).toHaveAttribute('src', '/brand/powered-by-bgg.webp');
    const logoLink = logo.closest('a');
    expect(logoLink).toHaveAttribute('href', 'https://boardgamegeek.com');
    expect(logoLink).toHaveAttribute('target', '_blank');
  });

  it('puts the logo on a light badge for dark footers so it stays legible', () => {
    const { rerender } = render(<BggAttribution />);
    expect(screen.getByRole('img', { name: 'Powered by BGG' }).closest('a')).not.toHaveClass('bg-paper-hi');

    rerender(<BggAttribution onDark />);
    expect(screen.getByRole('img', { name: 'Powered by BGG' }).closest('a')).toHaveClass('bg-paper-hi');
  });

  it('uses the given className for colour variants', () => {
    render(<BggAttribution className="text-ink-mute" />);
    expect(screen.getByText(/spieldaten von/i).closest('div')).toHaveClass('text-ink-mute');
  });
});
