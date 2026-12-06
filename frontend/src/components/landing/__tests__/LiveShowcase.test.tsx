import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, act } from '@testing-library/react';
import { LiveShowcase } from '../LiveShowcase';

const TOAST = 'Lena bringt Azul mit';

describe('LiveShowcase', () => {
  const realMatchMedia = window.matchMedia;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    window.matchMedia = realMatchMedia;
  });

  const lena = () => within(screen.getByTestId('phone-lena'));
  const tom = () => within(screen.getByTestId('phone-tom'));

  it('shows the change on Lena’s phone first, then with a notification on Tom’s', () => {
    render(<LiveShowcase />);
    expect(lena().getByText('Gesucht')).toBeInTheDocument();
    expect(tom().getByText('Gesucht')).toBeInTheDocument();

    act(() => { vi.advanceTimersByTime(1100); });
    expect(lena().queryByText('Gesucht')).not.toBeInTheDocument();
    expect(tom().queryByText(TOAST)).not.toBeInTheDocument();

    act(() => { vi.advanceTimersByTime(1000); });
    expect(tom().queryByText('Gesucht')).not.toBeInTheDocument();
    expect(tom().getByText(TOAST)).toBeInTheDocument();
  });

  it('shows the end result right away when reduced motion is preferred', () => {
    window.matchMedia = ((query: string) => ({
      ...realMatchMedia(query),
      matches: query.includes('prefers-reduced-motion'),
    })) as typeof window.matchMedia;

    render(<LiveShowcase />);

    expect(lena().queryByText('Gesucht')).not.toBeInTheDocument();
    expect(tom().getByText(TOAST)).toBeInTheDocument();
  });
});
