import { useEffect, useRef, useState } from 'react';
import type { Participant } from '../../types';
import { getToastMessage } from '../../utils/toastMessages';
import { GameCard } from '../GameCard';
import { ToastItem } from '../ToastProvider';
import { AppFrame } from './AppFrame';
import { Snapshot } from './Snapshot';
import { LENA, LIVE_GAME, TOM, setParticipation } from './sampleData';

const LENA_TAPS_MS = 1000;
const TOM_SEES_IT_MS = 1700;

const GAME_WITH_LENA = setParticipation(LIVE_GAME, 'bringers', LENA, true);
const TOAST_MESSAGE =
  getToastMessage({
    type: 'game:bringer-added',
    gameId: LIVE_GAME.id,
    participantId: LENA.id,
    participantName: LENA.name,
    gameName: LIVE_GAME.name,
  }) ?? '';

type Step = 'before' | 'lena' | 'both';

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Plays once, when Tom's phone (the lower one on mobile) scrolls into view. */
export function LiveShowcase() {
  const tomRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<Step>(() => (prefersReducedMotion() ? 'both' : 'before'));

  useEffect(() => {
    const tomsPhone = tomRef.current;
    if (!tomsPhone || prefersReducedMotion()) return;

    const timers: number[] = [];
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((item) => item.isIntersecting)) return;
        observer.disconnect();
        timers.push(
          window.setTimeout(() => setStep('lena'), LENA_TAPS_MS),
          window.setTimeout(() => setStep('both'), TOM_SEES_IT_MS),
        );
      },
      { threshold: 0.5 },
    );
    observer.observe(tomsPhone);

    return () => {
      observer.disconnect();
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  return (
    <section className="bg-paper py-14 sm:py-20">
      <div className="container mx-auto px-4 max-w-5xl">
        <div className="max-w-2xl">
          <h2 className="font-display text-3xl sm:text-4xl text-plum-deep">
            Lena tippt, Tom weiß Bescheid.
          </h2>
          <p className="mt-4 text-ink-soft text-base sm:text-lg leading-relaxed">
            Jede Änderung erscheint sofort auf allen Handys, ohne Neuladen und ohne Nachfragen in
            der Gruppe.
          </p>
        </div>

        <Snapshot
          className="mt-8 sm:mt-10"
          description="Zwei Handys mit derselben Liste: Lena trägt ein, dass sie Azul mitbringt. Auf Toms Handy erscheint das sofort, mit der Meldung „Lena bringt Azul mit“."
        >
          <div className="grid gap-6 md:grid-cols-2 md:gap-10">
            <Phone owner={LENA} label="Lenas Handy" updated={step !== 'before'} />
            <div ref={tomRef} className="md:mt-12">
              <Phone
                owner={TOM}
                label="Toms Handy"
                updated={step === 'both'}
                toast={step === 'both' ? TOAST_MESSAGE : undefined}
              />
            </div>
          </div>
        </Snapshot>
      </div>
    </section>
  );
}

interface PhoneProps {
  owner: Participant;
  label: string;
  updated: boolean;
  toast?: string;
}

function Phone({ owner, label, updated, toast }: PhoneProps) {
  return (
    <div data-testid={`phone-${owner.id}`} className="min-w-0 w-full max-w-[420px] mx-auto">
      <div className="mb-2 font-display text-lg font-semibold text-plum-deep">{label}</div>
      <AppFrame>
        <GameCard
          game={updated ? GAME_WITH_LENA : LIVE_GAME}
          currentParticipantId={owner.id}
          isLast
        />
        <div
          className={`h-20 bg-paper border-t border-rule items-center justify-end px-3 ${
            owner.id === TOM.id ? 'flex' : 'hidden md:flex'
          }`}
        >
          {toast && (
            <div className="motion-reduce:[&>*]:!animate-none">
              <ToastItem
                toast={{ id: 'sample', message: toast, createdAt: 0 }}
                isExiting={false}
                onDismiss={() => undefined}
              />
            </div>
          )}
        </div>
      </AppFrame>
    </div>
  );
}
