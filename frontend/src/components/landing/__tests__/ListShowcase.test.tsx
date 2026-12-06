import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { ListShowcase } from '../ListShowcase';

describe('ListShowcase', () => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch');

  beforeEach(() => {
    fetchSpy.mockClear();
    render(<ListShowcase />);
  });

  const list = () => screen.getByTestId('showcase-list');
  const stat = (label: string) => screen.getByText(label).previousElementSibling?.textContent;

  it('turns a wanted game into an available one when the visitor brings it', () => {
    const wantedBefore = within(list()).getAllByText('Gesucht').length;
    const availableBefore = Number(stat('Verfügbar'));
    expect(within(list()).queryByText('Du')).not.toBeInTheDocument();

    fireEvent.click(within(list()).getAllByTitle('Dieses Spiel mitbringen')[0]);

    expect(within(list()).getByText('Du')).toBeInTheDocument();
    expect(within(list()).queryAllByText('Gesucht')).toHaveLength(wantedBefore - 1);
    expect(stat('Verfügbar')).toBe(String(availableBefore + 1));
  });

  it('lets the visitor join and leave a game', () => {
    fireEvent.click(within(list()).getAllByTitle('Als Mitspieler eintragen')[0]);
    expect(within(list()).getByText('Du')).toBeInTheDocument();

    fireEvent.click(within(list()).getByTitle('Mich als Mitspieler austragen'));
    expect(within(list()).queryByText('Du')).not.toBeInTheDocument();
  });

  it('offers a reset only after something changed', () => {
    expect(screen.queryByRole('button', { name: 'Zurücksetzen' })).not.toBeInTheDocument();
    fireEvent.click(within(list()).getAllByTitle('Dieses Spiel mitbringen')[0]);

    fireEvent.click(screen.getByRole('button', { name: 'Zurücksetzen' }));

    expect(within(list()).queryByText('Du')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Zurücksetzen' })).not.toBeInTheDocument();
  });

  it('never talks to the server', () => {
    fireEvent.click(within(list()).getAllByTitle('Dieses Spiel mitbringen')[0]);
    fireEvent.click(within(list()).getAllByTitle('Als Mitspieler eintragen')[0]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
