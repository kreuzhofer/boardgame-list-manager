import { gameRepository, GameRepository, participantRepository, ParticipantRepository } from '../repositories';
import { sseManager } from './sse.service';
import { activityLogService } from './activityLog.service';
import { thumbnailService } from './thumbnailService';
import { prisma } from '../db/prisma';
import type { Game, GameEntity, Player, Bringer, PlayerEntity, BringerEntity } from '../types';

/** Subset of `EnrichmentData` we surface on the per-event Game API
 *  response. Read at request time so re-enrichment shows up
 *  immediately without a per-Game backfill. */
interface BggStats {
  minPlayers: number | null;
  maxPlayers: number | null;
  minPlaytime: number | null;
  maxPlaytime: number | null;
}

const EMPTY_STATS: BggStats = {
  minPlayers: null,
  maxPlayers: null,
  minPlaytime: null,
  maxPlaytime: null,
};

interface DeleteGameOptions {
  allowNonOwner?: boolean;
  allowNonEmpty?: boolean;
}

/**
 * GameService handles business logic for game management.
 * Transforms database entities to API response format and derives game status.
 * 
 * Requirements: 3.1, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 4.1-4.6
 */
export class GameService {
  constructor(
    private readonly repository: GameRepository = gameRepository,
    private readonly participantRepo: ParticipantRepository = participantRepository
  ) {}

  /**
   * Transforms a PlayerEntity to the API Player format
   * Requirements: 4.6 - Include full participant object (id and name) for each player
   */
  private transformPlayer(player: PlayerEntity): Player {
    return {
      id: player.id,
      participant: {
        id: player.participant.id,
        name: player.participant.name,
      },
      addedAt: player.addedAt,
    };
  }

  /**
   * Transforms a BringerEntity to the API Bringer format
   * Requirements: 4.6 - Include full participant object (id and name) for each bringer
   */
  private transformBringer(bringer: BringerEntity): Bringer {
    return {
      id: bringer.id,
      participant: {
        id: bringer.participant.id,
        name: bringer.participant.name,
      },
      addedAt: bringer.addedAt,
    };
  }

  /**
   * Derives game status based on bringers count.
   * - 'wunsch' if no bringers (game is requested but not available)
   * - 'verfuegbar' if has at least one bringer
   */
  private deriveStatus(bringersCount: number): 'wunsch' | 'verfuegbar' {
    return bringersCount === 0 ? 'wunsch' : 'verfuegbar';
  }

  /**
   * Transforms a GameEntity from the database to the API Game format
   * Requirements: 2.3, 2.4 - Include owner information
   * Requirements: 4.3, 4.4 - Include bggId and yearPublished
   * Feature: 014-alternate-names-search - Include alternate name data
   */
  private async transformGame(
    entity: GameEntity,
    isHidden: boolean = false,
    statsByBggId?: Map<number, BggStats>,
  ): Promise<Game> {
    let stats = EMPTY_STATS;
    if (entity.bggId !== null) {
      if (statsByBggId) {
        stats = statsByBggId.get(entity.bggId) ?? EMPTY_STATS;
      } else {
        // Single-entity callers (SSE broadcast paths) do an inline
        // lookup so the broadcast payload carries the same fields the
        // list endpoint does. One small JSONB read per mutation.
        const map = await this.loadBggStats([entity.bggId]);
        stats = map.get(entity.bggId) ?? EMPTY_STATS;
      }
    }
    return {
      id: entity.id,
      name: entity.name,
      owner: entity.owner ? { id: entity.owner.id, name: entity.owner.name } : null,
      bggId: entity.bggId,
      yearPublished: entity.yearPublished,
      bggRating: entity.bggRating,
      addedAsAlternateName: entity.addedAsAlternateName,
      alternateNames: entity.alternateNames ?? [],
      isPrototype: entity.isPrototype,
      isHidden,
      players: entity.players.map((p) => this.transformPlayer(p)),
      bringers: entity.bringers.map((b) => this.transformBringer(b)),
      status: this.deriveStatus(entity.bringers.length),
      minPlayers: stats.minPlayers,
      maxPlayers: stats.maxPlayers,
      minPlaytime: stats.minPlaytime,
      maxPlaytime: stats.maxPlaytime,
      createdAt: entity.createdAt,
    };
  }

  /** Batch-load BggGame stats for the given bggIds. JSONB read at
   *  request time means re-enrichment shows up immediately without a
   *  per-Game backfill. Unenriched / missing fields → null. */
  private async loadBggStats(bggIds: number[]): Promise<Map<number, BggStats>> {
    const map = new Map<number, BggStats>();
    if (bggIds.length === 0) return map;

    const rows = await prisma.bggGame.findMany({
      where: { id: { in: bggIds } },
      select: { id: true, enrichmentData: true },
    });
    for (const row of rows) {
      const data = (row.enrichmentData ?? {}) as {
        minPlayers?: number;
        maxPlayers?: number;
        minPlaytime?: number;
        maxPlaytime?: number;
      };
      map.set(row.id, {
        minPlayers: typeof data.minPlayers === 'number' ? data.minPlayers : null,
        maxPlayers: typeof data.maxPlayers === 'number' ? data.maxPlayers : null,
        minPlaytime: typeof data.minPlaytime === 'number' ? data.minPlaytime : null,
        maxPlaytime: typeof data.maxPlaytime === 'number' ? data.maxPlaytime : null,
      });
    }
    return map;
  }

  /**
   * Get all games with players and bringers
   * @returns Array of all games in API format
   */
  async getAllGames(eventId: string, participantId?: string): Promise<Game[]> {
    const entities = await this.repository.findAll(eventId);
    const bggIds = Array.from(
      new Set(entities.map((e) => e.bggId).filter((id): id is number => id !== null)),
    );
    const statsByBggId = await this.loadBggStats(bggIds);

    if (!participantId) {
      return Promise.all(
        entities.map((entity) => this.transformGame(entity, false, statsByBggId)),
      );
    }

    const hiddenGameIds = await this.repository.findHiddenGameIdsByParticipant(participantId);
    return Promise.all(
      entities.map((entity) =>
        this.transformGame(entity, hiddenGameIds.has(entity.id), statsByBggId),
      ),
    );
  }

  /**
   * Get a single game by ID
   * @param gameId - The game's unique identifier
   * @returns The game in API format, or null if not found
   * 
   * Requirements: 3.1, 3.2 (SSE selective refresh)
   */
  async getGameById(eventId: string, gameId: string, participantId?: string): Promise<Game | null> {
    const entity = await this.repository.findById(gameId, eventId);
    if (!entity) {
      return null;
    }
    if (!participantId) {
      return await this.transformGame(entity, false);
    }

    const isHidden = await this.repository.isGameHiddenForParticipant(gameId, participantId);
    return await this.transformGame(entity, isHidden);
  }

  /**
   * Create a new game
   * @param name - The game name
   * @param participantId - The participant ID of the participant creating the game
   * @param isBringing - Whether the participant is bringing the game
   * @param isPlaying - Whether the participant wants to play the game
   * @param isPrototype - Whether the game is marked as a prototype
   * @param bggId - Optional BoardGameGeek ID
   * @param yearPublished - Optional year the game was published
   * @param bggRating - Optional BGG rating
   * @param addedAsAlternateName - Optional alternate name used when adding
   * @param alternateNames - Optional array of all alternate names
   * @returns The created game in API format
   * @throws Error with German message if game name is empty or already exists
   * 
   * Requirements: 3.1, 3.3, 3.4, 4.1, 4.3, 4.4
   * Feature: 014-alternate-names-search - Store alternate name data
   */
  async createGame(
    eventId: string,
    name: string,
    participantId: string,
    isBringing: boolean,
    isPlaying: boolean,
    isPrototype: boolean = false,
    bggId?: number,
    yearPublished?: number,
    bggRating?: number,
    addedAsAlternateName?: string,
    alternateNames?: string[]
  ): Promise<Game> {
    // Validate game name
    const trimmedName = name.trim();
    if (!trimmedName) {
      throw new Error('Bitte einen Spielnamen eingeben.');
    }

    // Check for duplicate game name
    const existingGame = await this.repository.findByName(trimmedName, eventId);
    if (existingGame) {
      throw new Error('Ein Spiel mit diesem Namen existiert bereits.');
    }

    try {
      const entity = await this.repository.create({
        eventId,
        name: trimmedName,
        participantId,
        isBringing,
        isPlaying,
        isPrototype,
        bggId,
        yearPublished,
        bggRating,
        addedAsAlternateName,
        alternateNames,
      });
      
      const game = await this.transformGame(entity);
      
      // Get participant name for SSE event
      const participant = await this.participantRepo.findById(participantId, eventId);
      const participantName = participant?.name || 'Unbekannt';
      
      // Broadcast game:created event
      sseManager.broadcast(eventId, {
        type: 'game:created',
        gameId: game.id,
        participantId,
        participantName,
        gameName: game.name,
        isBringing,
      });

      await activityLogService.logEvent({
        actorParticipantId: participantId,
        eventType: 'game_created',
        gameId: game.id,
        eventId,
        metadata: {
          isBringing,
          isPlaying,
          isPrototype: game.isPrototype,
          bggId: game.bggId,
        },
      });
      
      return game;
    } catch (error) {
      // Handle Prisma unique constraint violation
      if (error instanceof Error && error.message.includes('Unique constraint')) {
        throw new Error('Ein Spiel mit diesem Namen existiert bereits.');
      }
      throw error;
    }
  }

  /**
   * Add a player to a game
   * @param gameId - The game's unique identifier
   * @param participantId - The participant's ID to add as a player
   * @returns The updated game in API format
   * @throws Error with German message if game not found or participant already a player
   * 
   * Requirements: 3.5, 4.2
   */
  async addPlayer(eventId: string, gameId: string, participantId: string): Promise<Game> {
    try {
      const entity = await this.repository.addPlayer(gameId, participantId, eventId);
      const isHidden = await this.repository.isGameHiddenForParticipant(gameId, participantId);
      const game = await this.transformGame(entity, isHidden);
      
      // Get participant name for SSE event
      const participant = await this.participantRepo.findById(participantId, eventId);
      const participantName = participant?.name || 'Unbekannt';
      
      // Broadcast game:player-added event
      sseManager.broadcast(eventId, {
        type: 'game:player-added',
        gameId,
        participantId,
        participantName,
        gameName: game.name,
      });

      await activityLogService.logEvent({
        actorParticipantId: participantId,
        eventType: 'player_added',
        gameId,
        eventId,
      });
      
      return game;
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === 'Game not found') {
          throw new Error('Spiel nicht gefunden.');
        }
        // Handle Prisma unique constraint violation
        if (error.message.includes('Unique constraint')) {
          throw new Error('Du bist bereits als Mitspieler eingetragen.');
        }
      }
      throw error;
    }
  }

  /**
   * Remove a player from a game
   * @param gameId - The game's unique identifier
   * @param participantId - The participant's ID to remove as a player
   * @returns The updated game in API format
   * @throws Error with German message if game not found or participant not a player
   * 
   * Requirements: 3.5, 4.4
   */
  async removePlayer(eventId: string, gameId: string, participantId: string): Promise<Game> {
    try {
      const entity = await this.repository.removePlayer(gameId, participantId, eventId);
      const isHidden = await this.repository.isGameHiddenForParticipant(gameId, participantId);
      const game = await this.transformGame(entity, isHidden);
      
      // Broadcast game:player-removed event
      sseManager.broadcast(eventId, {
        type: 'game:player-removed',
        gameId,
        participantId: participantId,
      });

      await activityLogService.logEvent({
        actorParticipantId: participantId,
        eventType: 'player_removed',
        gameId,
        eventId,
      });
      
      return game;
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === 'Game not found') {
          throw new Error('Spiel nicht gefunden.');
        }
        if (error.message === 'Participant is not a player of this game') {
          throw new Error('Du bist nicht in dieser Liste eingetragen.');
        }
      }
      throw error;
    }
  }

  /**
   * Add a bringer to a game
   * @param gameId - The game's unique identifier
   * @param participantId - The participant's ID to add as a bringer
   * @returns The updated game in API format
   * @throws Error with German message if game not found or participant already a bringer
   * 
   * Requirements: 3.6, 3.7, 4.3
   */
  async addBringer(eventId: string, gameId: string, participantId: string): Promise<Game> {
    try {
      const entity = await this.repository.addBringer(gameId, participantId, eventId);
      await this.repository.unhideGameIfExists(gameId, participantId);
      const game = await this.transformGame(entity, false);
      
      // Get participant name for SSE event
      const participant = await this.participantRepo.findById(participantId, eventId);
      const participantName = participant?.name || 'Unbekannt';
      
      // Broadcast game:bringer-added event
      sseManager.broadcast(eventId, {
        type: 'game:bringer-added',
        gameId,
        participantId,
        participantName,
        gameName: game.name,
      });

      await activityLogService.logEvent({
        actorParticipantId: participantId,
        eventType: 'bringer_added',
        gameId,
        eventId,
      });
      
      return game;
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === 'Game not found') {
          throw new Error('Spiel nicht gefunden.');
        }
        // Handle Prisma unique constraint violation
        if (error.message.includes('Unique constraint')) {
          throw new Error('Du bringst dieses Spiel bereits mit.');
        }
      }
      throw error;
    }
  }

  /**
   * Remove a bringer from a game
   * @param gameId - The game's unique identifier
   * @param participantId - The participant's ID to remove as a bringer
   * @returns The updated game in API format
   * @throws Error with German message if game not found or participant not a bringer
   * 
   * Requirements: 3.6, 4.5
   */
  async removeBringer(eventId: string, gameId: string, participantId: string): Promise<Game> {
    try {
      const entity = await this.repository.removeBringer(gameId, participantId, eventId);
      const isHidden = await this.repository.isGameHiddenForParticipant(gameId, participantId);
      const game = await this.transformGame(entity, isHidden);
      
      // Broadcast game:bringer-removed event
      sseManager.broadcast(eventId, {
        type: 'game:bringer-removed',
        gameId,
        participantId: participantId,
      });

      await activityLogService.logEvent({
        actorParticipantId: participantId,
        eventType: 'bringer_removed',
        gameId,
        eventId,
      });
      
      return game;
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === 'Game not found') {
          throw new Error('Spiel nicht gefunden.');
        }
        if (error.message === 'Participant is not a bringer of this game') {
          throw new Error('Du bist nicht in dieser Liste eingetragen.');
        }
      }
      throw error;
    }
  }

  /**
   * Delete a game
   * @param gameId - The game's unique identifier
   * @param participantId - The participant's ID requesting deletion (must be owner unless overridden)
   * @param options - Optional overrides for event owner/admin deletes
   * @throws Error with German message if:
   *   - Game not found (404)
   *   - Participant is not the owner (403)
   *   - Game has other players or bringers besides the owner (400)
   * 
   * Requirements: 3.2, 3.5, 3.6, 3.7
   * Feature: 023-custom-thumbnail-upload - Clean up thumbnails on deletion
   */
  async deleteGame(
    eventId: string,
    gameId: string,
    participantId: string,
    options: DeleteGameOptions = {}
  ): Promise<void> {
    // Find the game
    const entity = await this.repository.findById(gameId, eventId);
    
    if (!entity) {
      const error = new Error('Spiel nicht gefunden.');
      (error as Error & { code: string }).code = 'GAME_NOT_FOUND';
      throw error;
    }

    // Check ownership - participant must be the owner
    if (!options.allowNonOwner && entity.ownerId !== participantId) {
      const error = new Error('Du bist nicht berechtigt, dieses Spiel zu löschen.');
      (error as Error & { code: string }).code = 'FORBIDDEN';
      throw error;
    }

    // Check if game has other players or bringers besides the owner
    // Allow deletion if the only player/bringer is the owner themselves
    const hasOtherPlayers = entity.players.some(p => p.participant.id !== participantId);
    const hasOtherBringers = entity.bringers.some(b => b.participant.id !== participantId);
    
    if (!options.allowNonEmpty && (hasOtherPlayers || hasOtherBringers)) {
      const error = new Error('Das Spiel kann nicht gelöscht werden, solange noch andere Mitspieler oder Mitbringer eingetragen sind.');
      (error as Error & { code: string }).code = 'GAME_NOT_EMPTY';
      throw error;
    }

    // Clean up custom thumbnails for non-BGG games (Requirement 3.1, 3.3)
    // Only delete thumbnails for games without a BGG ID
    if (entity.bggId === null) {
      try {
        await thumbnailService.deleteThumbnails(gameId);
      } catch (error) {
        // Log but don't prevent game deletion (Requirement 3.2)
        console.error(`[GameService] Failed to delete thumbnails for game ${gameId}:`, error);
      }
    }

    // Delete the game
    await this.repository.delete(gameId, eventId);
    
    // Broadcast game:deleted event
    sseManager.broadcast(eventId, {
      type: 'game:deleted',
      gameId,
      participantId: participantId,
    });

    await activityLogService.logEvent({
      actorParticipantId: participantId,
      eventType: 'game_deleted',
      gameId,
      eventId,
    });
  }

  /**
   * Toggle prototype status for a game
   * @param gameId - The game's unique identifier
   * @param participantId - The participant requesting the change (must be owner)
   * @param isPrototype - The new prototype status
   * @returns The updated game
   * @throws Error if not owner, game has BGG ID, or game not found
   * 
   * Requirements: 022-prototype-toggle 1.1, 1.2, 1.3, 1.4
   */
  async togglePrototype(eventId: string, gameId: string, participantId: string, isPrototype: boolean): Promise<Game> {
    // Find the game
    const entity = await this.repository.findById(gameId, eventId);
    
    if (!entity) {
      const error = new Error('Spiel nicht gefunden.');
      (error as Error & { code: string }).code = 'GAME_NOT_FOUND';
      throw error;
    }

    // Check ownership - participant must be the owner
    if (entity.ownerId !== participantId) {
      const error = new Error('Du bist nicht berechtigt, dieses Spiel zu bearbeiten.');
      (error as Error & { code: string }).code = 'FORBIDDEN';
      throw error;
    }

    // Check that game has no BGG ID
    if (entity.bggId !== null) {
      const error = new Error('Nur Spiele ohne BGG-Eintrag können als Prototyp markiert werden.');
      (error as Error & { code: string }).code = 'VALIDATION_ERROR';
      throw error;
    }

    // Update prototype status
    const updatedEntity = await this.repository.updatePrototype(gameId, isPrototype, eventId);
    const isHidden = await this.repository.isGameHiddenForParticipant(gameId, participantId);
    const game = await this.transformGame(updatedEntity, isHidden);

    // Broadcast game:prototype-toggled event
    sseManager.broadcast(eventId, {
      type: 'game:prototype-toggled',
      gameId,
      participantId: participantId,
      isPrototype,
    });

    await activityLogService.logEvent({
      actorParticipantId: participantId,
      eventType: 'prototype_toggled',
      gameId,
      eventId,
      metadata: { isPrototype },
    });

    return game;
  }

  /**
   * Hide a game for a participant
   * @param gameId - The game's unique identifier
   * @param participantId - The participant's ID hiding the game
   * @returns The updated game in API format (with isHidden = true)
   * @throws Error with German message if game not found, participant is bringer, or already hidden
   */
  async hideGame(eventId: string, gameId: string, participantId: string): Promise<Game> {
    const entity = await this.repository.findById(gameId, eventId);

    if (!entity) {
      throw new Error('Spiel nicht gefunden.');
    }

    const isBringer = entity.bringers.some((bringer) => bringer.participant.id === participantId);
    if (isBringer) {
      throw new Error('Du bringst dieses Spiel mit und kannst es nicht ausblenden.');
    }

    try {
      await this.repository.hideGame(gameId, participantId);
    } catch (error) {
      if (error instanceof Error && error.message.includes('Unique constraint')) {
        throw new Error('Spiel ist bereits ausgeblendet.');
      }
      throw error;
    }

    await activityLogService.logEvent({
      actorParticipantId: participantId,
      eventType: 'game_hidden',
      gameId,
      eventId,
    });

    return this.transformGame(entity, true);
  // (transformGame is async — return propagates the promise)
  }

  /**
   * Unhide a game for a participant
   * @param gameId - The game's unique identifier
   * @param participantId - The participant's ID unhiding the game
   * @returns The updated game in API format (with isHidden = false)
   * @throws Error with German message if game not found or not hidden
   */
  async unhideGame(eventId: string, gameId: string, participantId: string): Promise<Game> {
    const entity = await this.repository.findById(gameId, eventId);

    if (!entity) {
      throw new Error('Spiel nicht gefunden.');
    }

    const removed = await this.repository.unhideGame(gameId, participantId);
    if (!removed) {
      throw new Error('Spiel ist nicht ausgeblendet.');
    }

    await activityLogService.logEvent({
      actorParticipantId: participantId,
      eventType: 'game_unhidden',
      gameId,
      eventId,
    });

    return this.transformGame(entity, false);
  }
}

// Export singleton instance
export const gameService = new GameService();
