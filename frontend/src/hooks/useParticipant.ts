/**
 * Custom hook for participant management
 * Stores participantId in localStorage and fetches participant data from API
 * Requirements: 5.4, 5.5, 5.6
 */

import { useState, useCallback, useEffect } from 'react';
import { participantsApi } from '../api/client';
import type { Participant } from '../types';

// Storage key for participant ID — per-event keyed by slug
export const PARTICIPANT_ID_STORAGE_KEY = 'boardgame_event_participant_id';
export const LEGACY_PARTICIPANT_ID_STORAGE_KEY = 'boardgame_event_user_id';

function participantKey(slug?: string): string {
  return slug ? `${PARTICIPANT_ID_STORAGE_KEY}:${slug}` : PARTICIPANT_ID_STORAGE_KEY;
}

/**
 * Read participant ID from localStorage
 */
function readParticipantId(slug?: string): string | null {
  try {
    const key = participantKey(slug);
    const current = localStorage.getItem(key);
    if (current) {
      return current;
    }

    // Legacy migration only for default event (no slug)
    if (!slug) {
      const legacy = localStorage.getItem(LEGACY_PARTICIPANT_ID_STORAGE_KEY);
      if (legacy) {
        localStorage.setItem(key, legacy);
        localStorage.removeItem(LEGACY_PARTICIPANT_ID_STORAGE_KEY);
        return legacy;
      }
    }

    return null;
  } catch {
    console.warn('Unable to read participant ID from localStorage');
    return null;
  }
}

/**
 * Write participant ID to localStorage
 */
function writeParticipantId(id: string, slug?: string): void {
  try {
    localStorage.setItem(participantKey(slug), id);
    if (!slug) {
      localStorage.removeItem(LEGACY_PARTICIPANT_ID_STORAGE_KEY);
    }
  } catch {
    console.warn('Unable to store participant ID in localStorage');
  }
}

/**
 * Remove participant ID from localStorage
 */
function removeParticipantId(slug?: string): void {
  try {
    localStorage.removeItem(participantKey(slug));
    if (!slug) {
      localStorage.removeItem(LEGACY_PARTICIPANT_ID_STORAGE_KEY);
    }
  } catch {
    console.warn('Unable to remove participant ID from localStorage');
  }
}

/** The server wants the Kennwort again; this says nothing about the participant. */
function isKennwortRequired(err: unknown): boolean {
  return err instanceof Error && 'code' in err && err.code === 'INVALID_EVENT_TOKEN';
}

export interface UseParticipantReturn {
  participant: Participant | null;
  isLoading: boolean;
  error: string | null;
  setParticipant: (participant: Participant) => void;
  clearParticipant: () => void;
  refreshParticipant: () => Promise<void>;
}

/**
 * Hook for managing participant in localStorage with API validation
 * @param enabled - False until the guest has entered the Kennwort; isLoading stays true until then
 * @returns Object with participant, isLoading, error, setParticipant, clearParticipant, and refreshParticipant
 * 
 * Requirements:
 * - 5.4: Store participant ID in localStorage
 * - 5.5: Verify participant still exists via API on load
 * - 5.6: Clear localStorage if participant no longer exists
 */
export function useParticipant(slug?: string, enabled: boolean = true): UseParticipantReturn {
  const [participant, setParticipantState] = useState<Participant | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  /**
   * Refresh participant data from API
   * Requirement 5.5: Verify participant still exists via API
   */
  const refreshParticipant = useCallback(async (): Promise<void> => {
    const storedParticipantId = readParticipantId(slug);
    
    if (!storedParticipantId) {
      setParticipantState(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);

    let fetchedParticipant: Participant | null = null;
    try {
      fetchedParticipant = (await participantsApi.getById(storedParticipantId)).participant;
    } catch (err) {
      // Keep the chosen name and stay in loading until the Kennwort was entered
      if (isKennwortRequired(err)) return;

      // Participant not found or other error
      console.warn('Failed to fetch participant:', err);
    }

    if (fetchedParticipant) {
      setParticipantState(fetchedParticipant);
    } else {
      // Requirement 5.6: Clear localStorage if participant no longer exists
      removeParticipantId(slug);
      setParticipantState(null);
    }

    setIsLoading(false);
  }, [slug]);

  /**
   * Set participant and store ID in localStorage
   * Requirement 5.4: Store participant ID in localStorage
   */
  const setParticipant = useCallback((newParticipant: Participant) => {
    writeParticipantId(newParticipant.id, slug);
    setParticipantState(newParticipant);
    setError(null);
  }, [slug]);

  /**
   * Clear participant from state and localStorage
   */
  const clearParticipant = useCallback(() => {
    removeParticipantId(slug);
    setParticipantState(null);
    setError(null);
  }, [slug]);

  // Validate stored participant as soon as the event data is accessible
  useEffect(() => {
    if (enabled) {
      refreshParticipant();
    }
  }, [enabled, refreshParticipant]);

  return {
    participant,
    isLoading,
    error,
    setParticipant,
    clearParticipant,
    refreshParticipant,
  };
}

export default useParticipant;
