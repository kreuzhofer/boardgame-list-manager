/**
 * Display parts of the event statistics that need no data loading.
 * Used by the statistics page and, with sample data, by the start page.
 */
import type { PopularGame, StatisticsData } from '../types';

interface StatCardProps {
  title: string;
  value: number | string;
  subtitle?: string;
  icon?: React.ReactNode;
  highlight?: boolean;
}

/**
 * StatCard - Individual statistic display card
 */
function StatCard({ title, value, subtitle, icon, highlight }: StatCardProps) {
  return (
    <div
      className={`bg-paper-hi rounded-lg shadow p-4 ${
        highlight ? 'ring-2 ring-plum' : ''
      }`}
    >
      <div className="flex items-center gap-3">
        {icon && (
          <div className="flex-shrink-0 text-plum">{icon}</div>
        )}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-ink-mute truncate">{title}</p>
          <p className="text-2xl font-bold text-ink">{value}</p>
          {subtitle && (
            <p className="text-xs text-ink-mute mt-1">{subtitle}</p>
          )}
        </div>
      </div>
    </div>
  );
}

interface PopularGamesListProps {
  games: PopularGame[];
}

/**
 * PopularGamesList - Displays ranked list of popular games
 * Requirement 8.4: Display the most popular games ranked by player interest count
 */
export function PopularGamesList({ games }: PopularGamesListProps) {
  if (games.length === 0) {
    return (
      <div className="bg-paper-hi rounded-lg shadow p-4">
        <h3 className="text-sm font-medium text-ink-mute mb-3">
          Beliebteste Spiele
        </h3>
        <p className="text-ink-mute text-sm">Noch keine Spiele vorhanden.</p>
      </div>
    );
  }

  // Show top 5 games
  const topGames = games.slice(0, 5);

  return (
    <div className="bg-paper-hi rounded-lg shadow p-4">
      <h3 className="text-sm font-medium text-ink-mute mb-3">
        Beliebteste Spiele
      </h3>
      <ul className="space-y-2">
        {topGames.map((game, index) => (
          <li
            key={game.id}
            className="flex items-center justify-between py-2 border-b border-rule-soft last:border-0"
          >
            <div className="flex items-center gap-3">
              <span
                className={`flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                  index === 0
                    ? 'bg-butter text-butter-deep'
                    : index === 1
                    ? 'bg-paper-lo text-ink-soft'
                    : index === 2
                    ? 'bg-butter-50 text-butter-deep'
                    : 'bg-paper-lo text-ink-mute'
                }`}
              >
                {index + 1}
              </span>
              <span className="text-sm font-medium text-ink truncate">
                {game.name}
              </span>
            </div>
            <span className="text-sm text-ink-mute flex-shrink-0">
              {game.playerCount} {game.playerCount === 1 ? 'Spieler' : 'Spieler'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface StatisticsCardsProps {
  statistics: StatisticsData;
  /** Two columns without icons, for narrow containers. */
  compact?: boolean;
}

/**
 * StatisticsCards - Game, participant and availability counts
 */
export function StatisticsCards({ statistics, compact = false }: StatisticsCardsProps) {
  // Icons for stat cards
  const gamesIcon = (
    <svg
      className="w-8 h-8"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
      />
    </svg>
  );

  const participantsIcon = (
    <svg
      className="w-8 h-8"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
      />
    </svg>
  );

  const availableIcon = (
    <svg
      className="w-8 h-8"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );

  const requestedIcon = (
    <svg
      className="w-8 h-8"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );

  return (
    <div className={`grid grid-cols-2 gap-4 ${compact ? '' : 'md:grid-cols-4'}`}>
      {/* Requirement 8.1: Total games count */}
      <StatCard
        title="Spiele gesamt"
        value={statistics.totalGames}
        icon={compact ? undefined : gamesIcon}
      />
      
      {/* Requirement 8.2: Total participants count */}
      <StatCard
        title="Teilnehmer"
        value={statistics.totalParticipants}
        icon={compact ? undefined : participantsIcon}
      />
      
      {/* Requirement 8.3: Available games (with bringers) */}
      <StatCard
        title="Verfügbare Spiele"
        value={statistics.availableGames}
        subtitle="Mit Bringer"
        icon={compact ? undefined : availableIcon}
      />
      
      {/* Requirement 8.3: Requested games (without bringers) */}
      <StatCard
        title="Gesuchte Spiele"
        value={statistics.requestedGames}
        subtitle="Ohne Bringer"
        icon={compact ? undefined : requestedIcon}
        highlight={statistics.requestedGames > 0}
      />
    </div>
  );
}
