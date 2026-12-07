/**
 * Unit tests for GameRow BggRatingBadge integration
 * Feature: bgg-rating-badge
 * **Validates: Requirements 3.1, 3.2, 5.2**
 */

import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { GameRow } from '../GameRow';
import { openBggPage } from '../BggModal';
import type { Game } from '../../types';

vi.mock('../ToastProvider', () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));

// Mock the BggModal module
vi.mock('../BggModal', () => ({
  openBggPage: vi.fn(),
}));

const createMockGame = (overrides: Partial<Game> = {}): Game => ({
  id: 'game-1',
  name: 'Test Game',
  owner: { id: 'user-1', name: 'Test User' },
  bggId: null,
  yearPublished: null,
  bggRating: null,
  addedAsAlternateName: null,
  alternateNames: [],
  isPrototype: false,
  isHidden: false,
  players: [],
  bringers: [],
  status: 'wunsch',
  createdAt: new Date(),
  ...overrides,
});

// Helper to render GameRow in a table context
const renderGameRow = (game: Game, props = {}) => {
  const defaultProps = {
    currentParticipantId: 'user-1',
    onAddPlayer: vi.fn(),
    onAddBringer: vi.fn(),
    onRemovePlayer: vi.fn(),
    onRemoveBringer: vi.fn(),
    onDeleteGame: vi.fn(),
    ...props,
  };

  return render(
    <table>
      <tbody>
        <GameRow game={game} {...defaultProps} />
      </tbody>
    </table>
  );
};

describe('GameRow BggRatingBadge Integration', () => {
  describe('Badge visibility', () => {
    /**
     * Requirement 3.1: Badge displays when bggRating exists
     * Requirement 5.2: GameRow displays badge next to BGG button
     */
    it('should render BggRatingBadge when game has bggRating', () => {
      const game = createMockGame({
        bggId: 123,
        bggRating: 7.5,
      });

      renderGameRow(game);

      // Badge should be visible with the rating
      expect(screen.getByText('7.5')).toBeInTheDocument();
    });

    /**
     * Requirement 3.2: Badge does not display when bggRating is null
     */
    it('should not render BggRatingBadge when game has no bggRating', () => {
      const game = createMockGame({
        bggId: 123,
        bggRating: null,
      });

      renderGameRow(game);

      // When there's no rating, the BGG button with rating badge is not shown
      // But the thumbnail should still be rendered (via LazyBggImage)
      expect(screen.getByTestId('lazy-bgg-image-container')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /BoardGameGeek Bewertung/ })).not.toBeInTheDocument();
    });

    it('should show the rating without a BGG link when game has no bggId', () => {
      const game = createMockGame({
        bggId: null,
        bggRating: 7.5,
      });

      renderGameRow(game);

      expect(screen.getByText('7.5')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /BoardGameGeek Bewertung/ })).not.toBeInTheDocument();
    });
  });

  describe('Badge display', () => {
    it('should display rating formatted to one decimal place', () => {
      const game = createMockGame({
        bggId: 123,
        bggRating: 8.0,
      });

      renderGameRow(game);

      expect(screen.getByText('8.0')).toBeInTheDocument();
    });

    it('should open the BGG page from the rating', () => {
      const game = createMockGame({
        bggId: 123,
        bggRating: 7.5,
      });

      renderGameRow(game);

      const rating = screen.getByRole('button', { name: 'BoardGameGeek Bewertung 7.5 – Seite öffnen' });
      expect(rating).toHaveAttribute('title', 'BoardGameGeek Seite öffnen (neuer Tab)');

      fireEvent.click(rating);
      expect(openBggPage).toHaveBeenCalledWith(123);
    });
  });
});
