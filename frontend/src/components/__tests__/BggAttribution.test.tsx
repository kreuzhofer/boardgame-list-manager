import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BggAttribution } from '../BggAttribution';

describe('BggAttribution', () => {
  it('credits BoardGameGeek by name with a link to boardgamegeek.com', () => {
    render(<BggAttribution />);

    const link = screen.getByRole('link', { name: /boardgamegeek/i });
    expect(link).toHaveAttribute('href', 'https://boardgamegeek.com');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noreferrer');
    expect(screen.getByText(/spieldaten von/i)).toBeInTheDocument();
  });

  it('uses the given className for colour variants', () => {
    render(<BggAttribution className="text-ink-mute" />);
    expect(screen.getByText(/spieldaten von/i).closest('p')).toHaveClass('text-ink-mute');
  });
});
