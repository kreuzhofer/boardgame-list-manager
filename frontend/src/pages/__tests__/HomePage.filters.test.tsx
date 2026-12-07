import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { HomePage } from '../HomePage';
import { LIST_GAMES, LIVE_GAME, VISITOR, setParticipation } from '../../components/landing/sampleData';

const [HEAT, CODENAMES, JUST_ONE] = LIST_GAMES;
// Nobody brings Heat, Just One and the hidden Azul
const GAMES = [
  setParticipation(HEAT, 'players', VISITOR, true),
  setParticipation(CODENAMES, 'bringers', VISITOR, true),
  JUST_ONE,
  { ...LIVE_GAME, isHidden: true },
];

vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  gamesApi: { getAll: vi.fn(async () => ({ games: GAMES })) },
  participantsApi: { getAll: vi.fn(async () => ({ participants: [] })) },
}));
vi.mock('../../components/ToastProvider', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../../hooks/useSSE', () => ({ useSSE: vi.fn() }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ account: null }) }));

const realMatchMedia = window.matchMedia;

function setPhone(isPhone: boolean) {
  window.matchMedia = ((query: string) => ({
    ...realMatchMedia(query),
    matches: query === '(max-width: 767px)' && isPhone,
  })) as typeof window.matchMedia;
}

async function renderPage({ phone }: { phone: boolean }) {
  setPhone(phone);
  render(<HomePage participant={VISITOR} />);
  await screen.findByRole('region', { name: 'Filter' });
}

const bar = () => within(screen.getByRole('region', { name: 'Filter' }));
const toggle = () => bar().getByRole('button', { name: /^Filter/ });
const pill = (label: string) => bar().getByRole('button', { name: new RegExp(`^${label} \\d+$`) });
const bringerField = () => bar().getByLabelText<HTMLInputElement>('Wer bringt mit?');
const playerField = () => bar().getByLabelText<HTMLInputElement>('Wer spielt mit?');
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const isListed = (name: string) => screen.queryAllByText(name).length > 0;

describe('HomePage filter bar', () => {
  beforeEach(() => {
    window.matchMedia = realMatchMedia;
  });
  afterEach(() => {
    window.matchMedia = realMatchMedia;
  });

  it('is closed at first on phones and opens and closes on its title', async () => {
    await renderPage({ phone: true });
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    expect(bar().queryByLabelText('Wer bringt mit?')).not.toBeInTheDocument();

    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
    expect(pill('Wunsch')).toBeInTheDocument();
    expect(playerField()).toBeInTheDocument();

    fireEvent.click(toggle());
    expect(bar().queryByLabelText('Wer bringt mit?')).not.toBeInTheDocument();
  });

  it('is open at first on desktop', async () => {
    await renderPage({ phone: false });
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
  });

  it('is the only way to filter', async () => {
    await renderPage({ phone: false });
    expect(screen.queryByText('Erweiterte Filter')).not.toBeInTheDocument();
    expect(screen.queryByText('Filter zurücksetzen')).not.toBeInTheDocument();
  });

  it('counts what the list would show, without hidden games', async () => {
    await renderPage({ phone: false });
    expect(pill('Bringe ich mit')).toHaveTextContent('1');
    expect(pill('Spiele ich mit')).toHaveTextContent('1');
    expect(pill('Wunsch')).toHaveTextContent('2');
    expect(pill('Ausgeblendet')).toHaveTextContent('1');

    fireEvent.click(pill('Spiele ich mit'));
    expect(pill('Spiele ich mit')).toHaveAttribute('aria-pressed', 'true');
    expect(pill('Wunsch')).toHaveTextContent('1');
  });

  it('disables pills that would empty the list, but never an active one', async () => {
    await renderPage({ phone: false });
    expect(pill('Prototyp')).toBeDisabled();
    expect(pill('Wunsch')).toBeEnabled();

    fireEvent.click(pill('Bringe ich mit'));
    expect(pill('Wunsch')).toBeDisabled();

    type(bringerField(), 'niemand');
    expect(pill('Bringe ich mit')).toHaveTextContent('0');
    expect(pill('Bringe ich mit')).toBeEnabled();
  });

  it('filters by part of a name and can empty the field again', async () => {
    await renderPage({ phone: false });
    type(bringerField(), 'to');
    expect(isListed('Codenames')).toBe(true);
    expect(isListed('Just One')).toBe(false);

    fireEvent.click(bar().getByRole('button', { name: '„Wer bringt mit?“ leeren' }));
    expect(bringerField().value).toBe('');
    expect(bringerField()).toHaveFocus();
    expect(isListed('Just One')).toBe(true);
  });

  it('names the active filters while closed', async () => {
    await renderPage({ phone: true });
    expect(toggle()).toHaveTextContent('Alle Spiele');

    fireEvent.click(toggle());
    fireEvent.click(pill('Wunsch'));
    type(playerField(), 'Mira');
    fireEvent.click(toggle());
    expect(toggle()).toHaveTextContent('Wunsch, spielt mit „Mira“');

    type(screen.getByRole('combobox'), 'heat');
    expect(toggle()).toHaveTextContent('Suche „heat“, Wunsch, spielt mit „Mira“');
  });

  it.each([
    ['closes the bar on phones', true, 'false'],
    ['leaves the bar open on desktop', false, 'true'],
  ])('clears everything on reset and %s', async (_label, phone, expanded) => {
    await renderPage({ phone });
    if (phone) fireEvent.click(toggle());
    expect(bar().queryByRole('button', { name: 'Zurücksetzen' })).not.toBeInTheDocument();

    fireEvent.click(pill('Wunsch'));
    type(playerField(), 'Mira');
    type(screen.getByRole('combobox'), 'heat');
    fireEvent.click(bar().getByRole('button', { name: 'Zurücksetzen' }));

    expect(toggle()).toHaveAttribute('aria-expanded', expanded);
    expect(toggle()).toHaveTextContent('Alle Spiele');
    expect(toggle()).toHaveFocus();
    expect(screen.getByRole('combobox')).toHaveValue('');
    expect(isListed('Codenames')).toBe(true);

    if (phone) fireEvent.click(toggle());
    expect(playerField().value).toBe('');
    expect(pill('Wunsch')).toHaveAttribute('aria-pressed', 'false');
  });

  it('explains an empty list and offers the reset there, which also closes the bar on phones', async () => {
    await renderPage({ phone: true });
    fireEvent.click(toggle());
    fireEvent.click(pill('Wunsch'));
    type(bringerField(), 'Tom');

    expect(screen.getByText('Kein Spiel passt zu: Wunsch, bringt mit „Tom“')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Zurücksetzen' }).at(-1)!);
    expect(isListed('Codenames')).toBe(true);
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
  });

  it('counts the games shown in the list header while filtering', async () => {
    await renderPage({ phone: false });
    expect(screen.getAllByText('4 Spiele (1 ausgeblendet)').length).toBeGreaterThan(0);
    fireEvent.click(pill('Wunsch'));
    expect(screen.getAllByText('2 Spiele').length).toBeGreaterThan(0);
  });

  it('keeps the count above the cards short when games are hidden', async () => {
    await renderPage({ phone: true });
    expect(screen.getByText('3 Spiele')).toBeInTheDocument();

    fireEvent.click(toggle());
    fireEvent.click(pill('Ausgeblendet'));
    expect(screen.getByText('1 Spiel')).toBeInTheDocument();
  });

  it.each([
    ['phone', true, /^Spiel suchen oder hinzufügen$/],
    ['desktop', false, /BoardGameGeek/],
  ])('uses a search hint that fits (%s)', async (_label, phone, hint) => {
    await renderPage({ phone });
    expect(screen.getByRole('combobox').getAttribute('placeholder')).toMatch(hint);
  });
});
