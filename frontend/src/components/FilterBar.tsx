/**
 * FilterBar - the one place to filter the game list.
 * Design: docs/superpowers/specs/2026-12-07-filter-bar-design.md
 */

import { useMemo, useRef } from 'react';
import { FilterPill } from './FilterPill';
import { applyAllFilters, describeActiveFilters } from '../utils/filtering';
import type { FilterState } from '../utils/filtering';
import type { Game } from '../types';

export interface FilterBarProps {
  /** All games, unfiltered: the pills count what each filter would show. */
  games: Game[];
  filters: FilterState;
  currentParticipantName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (patch: Partial<FilterState>) => void;
  onReset: () => void;
}

interface PillConfig {
  label: string;
  isActive: (filters: FilterState) => boolean;
  on: Partial<FilterState>;
  off: Partial<FilterState>;
}

const PILLS: PillConfig[] = [
  { label: 'Bringe ich mit', isActive: (f) => f.myGamesOnly, on: { myGamesOnly: true }, off: { myGamesOnly: false } },
  { label: 'Spiele ich mit', isActive: (f) => f.playerOnly, on: { playerOnly: true }, off: { playerOnly: false } },
  { label: 'Wunsch', isActive: (f) => f.wunschOnly, on: { wunschOnly: true }, off: { wunschOnly: false } },
  {
    label: 'Prototyp',
    isActive: (f) => f.prototypeFilter === 'only',
    on: { prototypeFilter: 'only' },
    off: { prototypeFilter: 'all' },
  },
  { label: 'Ausgeblendet', isActive: (f) => f.hiddenOnly, on: { hiddenOnly: true }, off: { hiddenOnly: false } },
];

const PANEL_ID = 'filter-bar-panel';

export function FilterBar({
  games,
  filters,
  currentParticipantName,
  open,
  onOpenChange,
  onChange,
  onReset,
}: FilterBarProps) {
  const toggleRef = useRef<HTMLButtonElement>(null);
  const activeLabels = describeActiveFilters(filters);

  const counts = useMemo(
    () => PILLS.map((pill) => applyAllFilters(games, { ...filters, ...pill.on }, currentParticipantName).length),
    [games, filters, currentParticipantName],
  );

  const handleReset = () => {
    onReset();
    // The reset button disappears, so keep the keyboard position in the bar
    toggleRef.current?.focus();
  };

  return (
    <section aria-label="Filter" className="bg-paper-hi border-[1.5px] border-rule rounded-xl">
      <button
        ref={toggleRef}
        type="button"
        onClick={() => onOpenChange(!open)}
        aria-expanded={open}
        aria-controls={PANEL_ID}
        className="w-full min-h-[44px] px-4 flex items-center gap-2.5 text-left text-plum-deep"
      >
        <Icon
          className="w-[18px] h-[18px]"
          path="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z"
        />
        <span className="font-bold">Filter</span>{' '}
        <span className="flex-1 min-w-0 truncate text-sm text-ink-soft">
          {activeLabels.join(', ') || 'Alle Spiele'}
        </span>
        <Icon className={`w-[18px] h-[18px] transition-transform ${open ? 'rotate-180' : ''}`} path="M19 9l-7 7-7-7" />
      </button>

      {open && (
        <div id={PANEL_ID} className="px-4 pt-1 pb-3 space-y-3">
          <div className="flex flex-wrap gap-2">
            {PILLS.map((pill, index) => {
              const active = pill.isActive(filters);
              return (
                <FilterPill
                  key={pill.label}
                  label={pill.label}
                  count={counts[index]}
                  active={active}
                  onClick={() => onChange(active ? pill.off : pill.on)}
                />
              );
            })}
            {/* In the pill row, so the list below does not move when it appears */}
            {activeLabels.length > 0 && (
              <button
                type="button"
                onClick={handleReset}
                className="min-h-[44px] ml-auto px-1 text-sm font-semibold text-blush-deep underline"
              >
                Zurücksetzen
              </button>
            )}
          </div>

          <div className="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-3">
            <NameField
              id="filter-bringer"
              label="Wer bringt mit?"
              value={filters.bringerQuery}
              onChange={(bringerQuery) => onChange({ bringerQuery })}
            />
            <NameField
              id="filter-player"
              label="Wer spielt mit?"
              value={filters.playerQuery}
              onChange={(playerQuery) => onChange({ playerQuery })}
            />
          </div>
        </div>
      )}
    </section>
  );
}

interface NameFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}

function NameField({ id, label, value, onChange }: NameFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div>
      <label htmlFor={id} className="block mb-1 text-[13px] font-semibold text-ink-soft">
        {label}
      </label>
      <div className="relative text-ink-soft">
        <Icon
          className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none"
          path="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
        />
        <input
          ref={inputRef}
          id={id}
          type="text"
          autoComplete="off"
          placeholder="Name"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="wg-input w-full !rounded-full !pl-10 !pr-11"
        />
        {value && (
          <button
            type="button"
            aria-label={`„${label}“ leeren`}
            onClick={() => {
              onChange('');
              inputRef.current?.focus();
            }}
            className="absolute right-0 top-0 w-11 h-11 flex items-center justify-center"
          >
            <Icon className="w-4 h-4" path="M6 6l12 12M18 6L6 18" />
          </button>
        )}
      </div>
    </div>
  );
}

function Icon({ path, className }: { path: string; className: string }) {
  return (
    <svg className={`flex-shrink-0 ${className}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={path} />
    </svg>
  );
}
