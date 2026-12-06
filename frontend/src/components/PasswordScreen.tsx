/**
 * Password gate for an event — the first screen most participants see.
 * Shares the AuthLayout shell with /login and /register.
 * Requirements: 1.1, 1.2, 1.3, 9.1
 */

import { useState, FormEvent } from 'react';
import { authApi, ApiError } from '../api/client';
import { AuthLayout } from './AuthLayout';
import { AuthPasswordField } from './AuthInputs';

interface PasswordScreenProps {
  slug?: string;
  eventName?: string;
  /**
   * Called on successful verify. The optional `participant` is the
   * per-event User the backend auto-resolved when an account JWT was
   * present — when set, the parent should skip the participant-pick
   * modal.
   */
  onAuthenticated: (
    token: string,
    participant?: { id: string; name: string } | null,
  ) => void;
}

const WRONG_PASSWORD = 'Das Kennwort stimmt nicht. Bitte versuche es noch einmal.';
const VERIFY_FAILED =
  'Die Anmeldung hat gerade nicht geklappt. Bitte versuche es später noch einmal.';

// Get event name from environment variable
const getDefaultEventName = (): string => {
  return import.meta.env.VITE_EVENT_NAME || 'Brettspieltreff';
};

export function PasswordScreen({ slug, eventName: eventNameProp, onAuthenticated }: PasswordScreenProps) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const eventName = eventNameProp || getDefaultEventName();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!password.trim()) {
      setError('Bitte das Kennwort des Treffs eingeben.');
      return;
    }

    setIsLoading(true);

    try {
      const response = await authApi.verify(password, slug);

      if (response.success) {
        onAuthenticated(response.token || '', response.participant ?? null);
      } else {
        setError(WRONG_PASSWORD);
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'INVALID_PASSWORD') {
        setError(WRONG_PASSWORD);
      } else {
        console.error('Event password check failed:', err);
        setError(VERIFY_FAILED);
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthLayout
      marketingEyebrow="Für Teilnehmer"
      marketingTitle={'Schön, dass\ndu dabei bist.'}
      marketingBody="Trag ein, welche Spiele du mitbringst, und sag der Gruppe, was du gern spielen würdest."
      marketingFootnote="Du brauchst kein Konto — nur das Kennwort des Treffs."
    >
      <div className="wg-label text-plum">Willkommen beim Treff</div>
      <h1 className="font-display text-3xl sm:text-4xl text-plum-deep mt-2 break-words">
        {eventName}
      </h1>
      <p className="mt-3 text-ink-soft text-sm">
        Gib das Kennwort ein, das du mit der Einladung bekommen hast.
      </p>

      {error && (
        <div
          role="alert"
          className="mt-6 p-3 bg-blush-50 border border-blush text-blush-deep rounded-lg text-sm"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-8 space-y-5">
        <AuthPasswordField
          id="password"
          label="Kennwort"
          toggleNoun="Kennwort"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={isLoading}
          autoFocus
        />
        <button
          type="submit"
          disabled={isLoading}
          className="wg-btn-primary wg-btn-lg w-full disabled:bg-plum-soft"
        >
          {isLoading ? 'Wird geprüft…' : 'Zum Treff'}
        </button>
      </form>
    </AuthLayout>
  );
}

export default PasswordScreen;
