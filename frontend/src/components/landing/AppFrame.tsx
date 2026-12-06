import type { ReactNode } from 'react';
import { SAMPLE_EVENT } from './sampleData';

/** Phone-like frame with the participant app header of the sample event. */
export function AppFrame({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`relative overflow-hidden rounded-[30px] border-[7px] border-ink bg-ink shadow-floating ${className}`}
    >
      <div className="bg-plum-deep px-4 py-3 flex items-center gap-2">
        <img src="/favicon.svg" alt="" aria-hidden="true" className="h-8 w-8 flex-shrink-0" />
        <div className="min-w-0 leading-tight">
          <div className="font-display text-lg text-paper-hi truncate">{SAMPLE_EVENT.name}</div>
          <div className="text-[10px] text-paper-hi/70 truncate">{SAMPLE_EVENT.meta}</div>
        </div>
      </div>
      {children}
    </div>
  );
}
