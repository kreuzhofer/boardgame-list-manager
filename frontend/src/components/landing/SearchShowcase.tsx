import { UnifiedDropdown } from '../UnifiedDropdown';
import { Snapshot } from './Snapshot';
import { SEARCH_BGG_RESULTS, SEARCH_IN_LIST, SEARCH_QUERY } from './sampleData';

const noop = () => undefined;

export function SearchShowcase() {
  return (
    <section id="features" className="bg-paper-hi border-y border-rule py-14 sm:py-20 scroll-mt-4">
      <div className="container mx-auto px-4 max-w-6xl grid gap-8 lg:gap-16 lg:grid-cols-[1.35fr_1fr] lg:items-center">
        <div className="lg:order-2">
          <h2 className="font-display text-3xl sm:text-4xl text-plum-deep">
            Tipp den Namen, der Rest ist schon da.
          </h2>
          <p className="mt-4 text-ink-soft text-base sm:text-lg leading-relaxed max-w-prose">
            Über 180.000 Spiele aus BoardGameGeek, mit Cover, Jahr und Bewertung. Steht eins
            schon auf der Liste, siehst du gleich, wer es mitbringt.
          </p>
        </div>

        <Snapshot
          className="min-w-0"
          description="Die Suche in der App: Zu „cascadia“ zeigt sie Cascadia als schon eingetragen, Tom bringt es mit, und darunter drei weitere Treffer von BoardGameGeek."
        >
          <div className="rounded-2xl bg-plum-50 p-4 sm:p-8">
            <div className="wg-input flex items-center ring-2 ring-plum border-plum">
              {SEARCH_QUERY}
              <span className="ml-0.5 h-5 w-px bg-ink" />
            </div>
            {/* In the app the results float over the list; here they take up space. */}
            <div className="[&>[role=listbox]]:static [&>[role=listbox]]:mt-2">
              <UnifiedDropdown
                query={SEARCH_QUERY}
                isOpen
                matchingGames={SEARCH_IN_LIST}
                totalMatchingGames={SEARCH_IN_LIST.length}
                bggResults={SEARCH_BGG_RESULTS}
                isBggLoading={false}
                hasMoreBggResults={false}
                visibleBggCount={SEARCH_BGG_RESULTS.length}
                selectedIndex={1}
                existingBggIds={new Set()}
                onInListeClick={noop}
                onBggClick={noop}
                onShowMore={noop}
              />
            </div>
          </div>
        </Snapshot>
      </div>
    </section>
  );
}
