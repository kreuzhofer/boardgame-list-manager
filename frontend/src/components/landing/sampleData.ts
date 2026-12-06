/**
 * Sample event for the start page. Guests are made up; games, years and
 * ratings are real BGG entries so the covers load like in the app.
 */
import type { BggSearchResult, Game, Participant, StatisticsData } from '../../types';

export const SAMPLE_EVENT = {
  name: 'Spieleabend April',
  meta: 'Fr., 24. April • 19:00 Uhr • Vereinsheim',
};

export const VISITOR: Participant = { id: 'visitor', name: 'Du' };
export const LENA: Participant = { id: 'lena', name: 'Lena' };
export const TOM: Participant = { id: 'tom', name: 'Tom' };
const MIRA: Participant = { id: 'mira', name: 'Mira' };
const JONAS: Participant = { id: 'jonas', name: 'Jonas' };

const ADDED_AT = new Date('2026-04-01T18:00:00Z');

const entry = (participant: Participant) => ({
  id: `entry-${participant.id}`,
  participant,
  addedAt: ADDED_AT,
});

type GameFacts = Pick<
  Game,
  'name' | 'yearPublished' | 'bggRating' | 'minPlayers' | 'maxPlayers' | 'minPlaytime' | 'maxPlaytime'
> & { bggId: number };

function sampleGame(facts: GameFacts, bringers: Participant[], players: Participant[]): Game {
  return {
    ...facts,
    id: `sample-${facts.bggId}`,
    owner: null,
    addedAsAlternateName: null,
    alternateNames: [],
    isPrototype: false,
    isHidden: false,
    bringers: bringers.map(entry),
    players: players.map(entry),
    status: bringers.length > 0 ? 'verfuegbar' : 'wunsch',
    createdAt: ADDED_AT,
  };
}

/**
 * Returns a copy with the participant added to or removed from a list.
 * Added first, because cards collapse everyone after the second name.
 */
export function setParticipation(
  game: Game,
  list: 'bringers' | 'players',
  participant: Participant,
  isIn: boolean,
): Game {
  const others = game[list].filter((item) => item.participant.id !== participant.id);
  const next = { ...game, [list]: isIn ? [entry(participant), ...others] : others };
  return { ...next, status: next.bringers.length > 0 ? 'verfuegbar' : 'wunsch' };
}

const AZUL: GameFacts = {
  bggId: 230802, name: 'Azul', yearPublished: 2017, bggRating: 7.7,
  minPlayers: 2, maxPlayers: 4, minPlaytime: 30, maxPlaytime: 45,
};
const HEAT: GameFacts = {
  bggId: 366013, name: 'Heat: Pedal to the Metal', yearPublished: 2022, bggRating: 8.0,
  minPlayers: 1, maxPlayers: 6, minPlaytime: 30, maxPlaytime: 60,
};
const CODENAMES: GameFacts = {
  bggId: 178900, name: 'Codenames', yearPublished: 2015, bggRating: 7.5,
  minPlayers: 2, maxPlayers: 8, minPlaytime: 15, maxPlaytime: 15,
};
const CASCADIA: GameFacts = {
  bggId: 295947, name: 'Cascadia', yearPublished: 2021, bggRating: 7.9,
  minPlayers: 1, maxPlayers: 4, minPlaytime: 30, maxPlaytime: 45,
};
const JUST_ONE: GameFacts = {
  bggId: 254640, name: 'Just One', yearPublished: 2018, bggRating: 7.6,
  minPlayers: 3, maxPlayers: 7, minPlaytime: 20, maxPlaytime: 20,
};

/** Games in the list visitors can try out. */
export const LIST_GAMES: Game[] = [
  sampleGame(HEAT, [], [MIRA, JONAS]),
  sampleGame(CODENAMES, [TOM], [LENA, MIRA]),
  sampleGame(JUST_ONE, [], [LENA]),
];

/** The game that changes on both phones in the live section. */
export const LIVE_GAME: Game = sampleGame(AZUL, [], [TOM, MIRA]);

/** Lena's games for the print list. */
export const PRINT_GAMES: Game[] = [
  sampleGame(AZUL, [LENA], [TOM, MIRA]),
  sampleGame(CASCADIA, [LENA], [JONAS]),
  sampleGame(JUST_ONE, [LENA], [TOM]),
];

/** What the app finds for "cascadia". */
export const SEARCH_QUERY = 'cascadia';
export const SEARCH_IN_LIST = [
  { id: 'sample-295947', name: 'Cascadia', bggId: 295947, bringerNames: ['Tom'], matchedAlternateName: null },
];
export const SEARCH_BGG_RESULTS: BggSearchResult[] = [
  { id: 446815, name: 'Cascadia: Alpine Lakes', yearPublished: 2026, rating: 8.0 },
  { id: 433007, name: 'Cascadia Junior', yearPublished: 2025, rating: 7.1 },
  { id: 407318, name: 'Cascadia: Rolling Rivers', yearPublished: 2024, rating: 7.2 },
];

export const SAMPLE_STATISTICS: StatisticsData = {
  totalGames: 23,
  totalParticipants: 14,
  availableGames: 17,
  requestedGames: 6,
  popularGames: [
    { id: 'p1', name: 'Heat: Pedal to the Metal', playerCount: 9 },
    { id: 'p2', name: 'Codenames', playerCount: 8 },
    { id: 'p3', name: 'Azul', playerCount: 6 },
    { id: 'p4', name: 'Cascadia', playerCount: 5 },
  ],
  releaseYearCounts: [],
};
