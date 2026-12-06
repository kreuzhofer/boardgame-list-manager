import { useState } from 'react';
import type { Game } from '../../types';
import { GameCard } from '../GameCard';
import { StatChip } from '../StatChip';
import { AppFrame } from './AppFrame';
import { LIST_GAMES, VISITOR, setParticipation } from './sampleData';

/** The real game list with sample guests. Everything stays in this component. */
export function ListShowcase() {
  const [games, setGames] = useState<Game[]>(LIST_GAMES);
  // New key on reset: remounts the cards, including swiped-away ones.
  const [round, setRound] = useState(0);

  const update = (list: 'bringers' | 'players', isIn: boolean) => (gameId: string) =>
    setGames((current) =>
      current.map((game) => (game.id === gameId ? setParticipation(game, list, VISITOR, isIn) : game)),
    );

  const reset = () => {
    setGames(LIST_GAMES);
    setRound((n) => n + 1);
  };

  const available = games.filter((game) => game.status === 'verfuegbar').length;
  const wanted = games.length - available;

  return (
    <section className="bg-plum-deep text-paper-hi py-14 sm:py-20">
      <div className="container mx-auto px-4 max-w-6xl grid gap-10 lg:gap-16 lg:grid-cols-[1fr_440px] lg:items-center">
        <div>
          <h2 className="font-display text-3xl sm:text-5xl text-paper-hi leading-tight">
            Probier’s aus: Was bringst du mit?
          </h2>
          <p className="mt-4 text-paper-hi/85 text-base sm:text-lg leading-relaxed max-w-prose">
            Das ist die echte Spieleliste, nur mit erfundenen Gästen. Bei „Gesucht“ möchte jemand
            mitspielen, aber noch bringt keiner das Spiel mit.
          </p>

          <ul className="mt-6 space-y-3">
            <li className="flex items-center gap-3">
              <span className="w-11 h-11 rounded-lg bg-paper-hi flex items-center justify-center flex-shrink-0">
                <img src="/package.svg?v=2" alt="" className="w-6 h-6" />
              </span>
              Ich bringe das Spiel mit
            </li>
            <li className="flex items-center gap-3">
              <span className="w-11 h-11 rounded-lg bg-paper-hi flex items-center justify-center flex-shrink-0">
                <img src="/meeple.svg" alt="" className="w-6 h-6" />
              </span>
              Ich möchte mitspielen
            </li>
          </ul>

          {/* Desktop only: on phones the counts would be out of sight while tapping. */}
          <div className="mt-8 hidden lg:flex flex-wrap items-center gap-3">
            <StatChip n={available} label="Verfügbar" tone="sage" />
            <StatChip n={wanted} label="Gesucht" tone="butter" />
          </div>
        </div>

        <div className="min-w-0 w-full max-w-[440px] mx-auto">
          <AppFrame>
            <div key={round} data-testid="showcase-list">
              {games.map((game, index) => (
                <GameCard
                  key={game.id}
                  game={game}
                  currentParticipantId={VISITOR.id}
                  onAddBringer={update('bringers', true)}
                  onRemoveBringer={update('bringers', false)}
                  onAddPlayer={update('players', true)}
                  onRemovePlayer={update('players', false)}
                  onHideGame={(gameId) =>
                    setGames((current) => current.filter((item) => item.id !== gameId))
                  }
                  isLast={index === games.length - 1}
                />
              ))}
            </div>
          </AppFrame>
          <div className="mt-3 min-h-11 flex items-center justify-between gap-3 text-sm text-paper-hi/80">
            <span>Nur zum Ausprobieren, nichts wird gespeichert.</span>
            {games !== LIST_GAMES && (
              <button
                type="button"
                onClick={reset}
                className="min-h-11 px-2 font-bold text-paper-hi underline underline-offset-4"
              >
                Zurücksetzen
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
