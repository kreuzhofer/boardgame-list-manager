import { PrintList } from '../PrintList';
import { PopularGamesList, StatisticsCards } from '../StatisticsSummary';
import { Snapshot } from './Snapshot';
import { LENA, PRINT_GAMES, SAMPLE_STATISTICS } from './sampleData';

export function OverviewShowcase() {
  return (
    <section className="bg-paper-lo py-14 sm:py-20 overflow-hidden">
      <div className="container mx-auto px-4 max-w-6xl">
        <div className="lg:flex lg:items-end lg:justify-between lg:gap-16">
          <h2 className="font-display text-3xl sm:text-4xl text-plum-deep lg:max-w-md">
            Du siehst, was noch fehlt.
          </h2>
          <p className="mt-4 lg:mt-0 text-ink-soft text-base sm:text-lg leading-relaxed max-w-prose">
            Welche Spiele sind gefragt, welche bringt noch keiner mit? Und wer lieber Papier in der
            Hand hat, druckt seine Liste aus und legt sie auf den Tisch.
          </p>
        </div>

        <div className="mt-8 sm:mt-10 grid gap-8 lg:gap-10 lg:grid-cols-[1.25fr_1fr] lg:items-start">
          <Snapshot
            className="min-w-0"
            description="Die Statistik eines Treffs: 23 Spiele, 14 Teilnehmer, 17 verfügbare und 6 gesuchte Spiele, dazu die beliebtesten Spiele mit Heat auf Platz eins."
          >
            <div className="space-y-4">
              <StatisticsCards statistics={SAMPLE_STATISTICS} compact />
              <PopularGamesList games={SAMPLE_STATISTICS.popularGames} />
            </div>
          </Snapshot>

          <Snapshot
            className="min-w-0"
            description="Lenas ausgedruckte Liste mit den drei Spielen, die sie mitbringt, und den Mitspielern."
          >
            <div className="mx-auto max-w-[420px] rotate-[1.5deg] bg-paper-hi shadow-floating p-5 sm:p-7 [&_th]:!px-2 [&_td]:!px-2 text-sm">
              <PrintList
                participantName={LENA.name}
                participantId={LENA.id}
                games={PRINT_GAMES}
                titleAs="p"
              />
            </div>
          </Snapshot>
        </div>
      </div>
    </section>
  );
}
