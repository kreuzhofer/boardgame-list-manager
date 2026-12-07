import type { FC } from 'react';

export interface FilterPillProps {
  label: string;
  /** Games the list would show with this filter. */
  count: number;
  active: boolean;
  onClick: () => void;
}

/** Disabled when it would empty the list; an active pill can always be switched off. */
export const FilterPill: FC<FilterPillProps> = ({ label, count, active, onClick }) => {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      disabled={count === 0 && !active}
      className={`inline-flex items-center gap-2 min-h-[44px] px-3 rounded-full font-sans text-sm font-semibold whitespace-nowrap border-[1.5px] transition-colors ${
        active
          ? 'bg-plum text-paper-hi border-plum'
          : 'bg-paper-hi text-ink border-ink-mute/60 enabled:hover:bg-paper-lo disabled:bg-paper disabled:text-ink-mute disabled:border-rule disabled:cursor-default'
      }`}
    >
      {label} <span className="text-[13px] font-medium">{count}</span>
    </button>
  );
};
