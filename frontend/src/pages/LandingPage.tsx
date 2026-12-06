import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { BggAttribution } from '../components/BggAttribution';
import { ListShowcase } from '../components/landing/ListShowcase';
import { LiveShowcase } from '../components/landing/LiveShowcase';
import { OverviewShowcase } from '../components/landing/OverviewShowcase';
import { SearchShowcase } from '../components/landing/SearchShowcase';
import { useAuth } from '../contexts/AuthContext';

const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:3006';

function smoothScrollTo(id: string) {
  const el = document.getElementById(id);
  if (el) {
    el.scrollIntoView({ behavior: 'smooth' });
  }
}

export function LandingPage() {
  const { isAuthenticated, account } = useAuth();

  useEffect(() => {
    document.title = 'Brettspieltreff — Spieleabende einfach organisieren';
  }, []);

  const bmcBase = 'https://www.buymeacoffee.com/kreuzhofer';

  return (
    <div className="min-h-screen bg-paper font-sans text-ink">
      {/* ── Header ──────────────────────────────────────────────── */}
      <header className="container mx-auto px-4 py-3 sm:py-4 flex items-center justify-between gap-3">
        <Link to="/" className="flex items-center gap-2 sm:gap-2.5 min-h-11">
          <img
            src="/favicon.svg"
            alt=""
            aria-hidden="true"
            className="w-9 h-9"
          />
          <span className="font-display text-lg sm:text-[22px] text-plum-deep">
            Brettspieltreff
          </span>
        </Link>

        <div className="flex items-center gap-2.5">
          {isAuthenticated && account ? (
            <Link
              to="/events"
              className="wg-btn-primary"
            >
              Meine Events
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className="wg-btn-secondary"
              >
                Anmelden
              </Link>
              {/* Phones have no room next to the wordmark; the donate section covers them. */}
              <a
                href={bmcBase}
                target="_blank"
                rel="noreferrer"
                className="wg-btn-donate hidden sm:inline-flex"
              >
                <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path d="M3.172 5.172a4 4 0 015.656 0L10 6.343l1.172-1.171a4 4 0 115.656 5.656L10 17.657l-6.828-6.829a4 4 0 010-5.656z" />
                </svg>
                Spenden
              </a>
            </>
          )}
        </div>
      </header>

      {/* ── Hero ────────────────────────────────────────────────── */}
      <section className="container mx-auto px-4 pt-10 pb-14 sm:pt-16 sm:pb-20 lg:grid lg:grid-cols-[1.1fr_1fr] lg:gap-12 lg:items-center">
        {/* Left column */}
        <div>
          <p className="wg-label text-plum">
            Brettspielabende, ohne Listen-Chaos
          </p>

          <h1 className="font-display text-5xl sm:text-6xl lg:text-[88px] leading-[1.02] mt-5">
            <span className="text-plum-deep">Wer bringt was?</span>
            <br />
            <span className="text-sage-deep">Endlich klar.</span>
          </h1>

          <p className="font-sans text-lg leading-[1.55] max-w-[520px] mt-6 text-ink">
            Vom Stammtisch zu Hause bis zum gro&szlig;en Vereinstreffen &mdash; eine gemeinsame Liste, jeder tr&auml;gt ein, was er mitbringt oder spielen m&ouml;chte. Kostenlos, deutsch, ohne Konto.
          </p>

          <div className="flex flex-wrap items-center gap-3 mt-8">
            {isAuthenticated && account ? (
              <Link
                to="/events"
                className="wg-btn-primary h-12 px-6 text-base"
              >
                Meine Events
              </Link>
            ) : (
              <Link
                to="/register"
                className="wg-btn-primary h-12 px-6 text-base"
              >
                <svg className="w-5 h-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path fillRule="evenodd" d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z" clipRule="evenodd" />
                </svg>
                Treff erstellen
              </Link>
            )}
            <button
              onClick={() => smoothScrollTo('features')}
              className="wg-btn-toggle h-12 px-6 text-base"
            >
              So funktioniert&rsquo;s
            </button>
          </div>

          <p className="mt-4 text-xs text-ink-soft">
            Kein Konto n&ouml;tig f&uuml;r Teilnehmer &middot; Organisatoren melden sich kostenlos an
          </p>
        </div>

        {/* Right column — tilted card mock */}
        <div className="mt-16 max-w-xl lg:mt-0 lg:max-w-none">
          <div className="relative -rotate-[1.5deg]">
            {/* Butter sticker */}
            <span className="absolute -top-6 -right-1 sm:-top-4 sm:-right-2 rotate-[8deg] bg-butter text-plum-deep font-display text-[16px] font-semibold rounded-full py-2.5 px-4 shadow z-10">
              kostenlos &middot; f&uuml;r alle
            </span>

            <div className="bg-paper-hi border-[1.5px] border-rule rounded-[18px] shadow-raised p-5">
              {/* Card header */}
              <div className="flex items-center gap-2 mb-4">
                <span className="w-2 h-2 rounded-full bg-sage" />
                <span className="wg-label text-ink-soft">
                  Spieleabend April &middot; 23 Spiele
                </span>
              </div>

              {/* Game rows — styled like real GameCard/GameRow */}
              {[
                { name: 'Ark Nova', bggId: 342942, players: '1–4', time: '90 Min', year: '2021', rating: '8.5', status: 'verfuegbar' as const, bringer: 'LM' },
                { name: 'Brass: Birmingham', bggId: 224517, players: '2–4', time: '120 Min', year: '2018', rating: '8.6', status: 'wunsch' as const, bringer: null },
                { name: 'Cascadia', bggId: 295947, players: '1–4', time: '45 Min', year: '2021', rating: '7.9', status: 'verfuegbar' as const, bringer: 'TS' },
              ].map((game, i) => (
                <div key={game.name} className={`flex items-center gap-3 py-3 ${i > 0 ? 'border-t border-rule-soft' : ''}`}>
                  {/* Thumbnail */}
                  <img
                    src={`${apiUrl}/api/bgg/image/${game.bggId}/micro`}
                    alt={game.name}
                    className="w-12 h-12 rounded-lg object-cover bg-paper-lo flex-shrink-0"
                  />
                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={`w-[7px] h-[7px] rounded-full flex-shrink-0 ${game.status === 'verfuegbar' ? 'bg-sage' : 'bg-butter'}`} />
                      <span className="font-display text-[15px] font-semibold text-ink leading-tight truncate">{game.name}</span>
                    </div>
                    <div className="flex items-center gap-1.5 mt-1 text-ink-soft text-[11px]">
                      <span>{game.year}</span>
                      <span className="w-[3px] h-[3px] rounded-full bg-ink-mute" />
                      <span>{game.players}</span>
                      <span className="w-[3px] h-[3px] rounded-full bg-ink-mute" />
                      <span>{game.time}</span>
                      <span className="w-[3px] h-[3px] rounded-full bg-ink-mute" />
                      <span className="text-butter-deep font-bold">&#9733; {game.rating}</span>
                    </div>
                  </div>
                  {/* Status tag */}
                  {game.bringer ? (
                    <span className="text-[11px] font-bold bg-sage-50 text-sage-deep px-2.5 py-1 rounded-full flex-shrink-0">{game.bringer}</span>
                  ) : (
                    <span className="text-[11px] font-bold bg-butter-50 text-butter-deep px-2.5 py-1 rounded-full flex-shrink-0">Wunsch</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── The app itself, with sample data ────────────────────── */}
      <SearchShowcase />
      <ListShowcase />
      <LiveShowcase />
      <OverviewShowcase />

      {/* ── Use cases ───────────────────────────────────────────── */}
      <section className="bg-paper pt-14 sm:pt-20">
        <div className="container mx-auto px-4 max-w-5xl grid gap-8 md:grid-cols-2 md:gap-16">
          <div>
            <h2 className="font-display text-2xl text-plum-deep">F&uuml;r den Abend zu Hause</h2>
            <p className="mt-3 text-ink-soft leading-relaxed">
              Treff erstellen, Link in die Gruppe schicken, fertig. Deine G&auml;ste brauchen nur
              das Kennwort und kein Konto.
            </p>
          </div>
          <div>
            <h2 className="font-display text-2xl text-plum-deep">F&uuml;r Verein und Community</h2>
            <p className="mt-3 text-ink-soft leading-relaxed">
              Mehrere Treffs laufen nebeneinander, jeder mit eigenem Link und Kennwort. Auch mit
              vielen G&auml;sten beh&auml;ltst du den &Uuml;berblick.
            </p>
          </div>
        </div>
      </section>

      {/* ── Kaffeekassenprinzip ──────────────────────────────────── */}
      <section className="bg-paper py-14 sm:py-20">
        <div className="container mx-auto px-4">
          <div className="bg-paper-hi border-l-4 border-butter rounded-2xl p-6 sm:p-9 max-w-5xl mx-auto bg-gradient-to-br from-butter-50 to-transparent">
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-8 items-center">
              <div>
                <p className="text-butter-deep text-sm font-bold">Frei und werbefrei</p>
                <h2 className="font-display text-2xl sm:text-4xl text-plum-deep mt-2.5">
                  Kaffeekassen&shy;prinzip.
                </h2>
                <p className="mt-3 text-[15px] leading-relaxed max-w-[600px]">
                  Brettspieltreff ist und bleibt kostenlos. Wer mag, wirft etwas in die digitale Kaffeekasse &mdash; das h&auml;lt Server, Domain und Entwickler bei Laune.
                </p>
              </div>
              <a
                href={bmcBase}
                target="_blank"
                rel="noreferrer"
                className="wg-btn-donate h-12 px-6 text-base sm:justify-self-start"
              >
                Einen Kaffee spendieren
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* ── Final CTA ───────────────────────────────────────────── */}
      {!isAuthenticated && (
        <section className="bg-ink py-14 sm:py-20">
          <div className="container mx-auto px-4 max-w-3xl text-center">
            <h2 className="font-display text-3xl text-paper-hi">
              Bereit f&uuml;r den n&auml;chsten Spieleabend?
            </h2>
            <p className="text-paper-hi/70 mt-3">
              Erstelle in zwei Minuten einen Treff, teile den Link, und ihr seid startklar.
            </p>
            <Link
              to="/register"
              className="wg-btn-secondary mt-8 h-12 px-8 text-base"
            >
              Kostenlos registrieren
            </Link>
          </div>
        </section>
      )}

      {/* ── Footer ──────────────────────────────────────────────── */}
      <footer className={`bg-ink border-t border-ink-soft text-ink-mute py-8 text-sm${!isAuthenticated ? '' : ' mt-0'}`}>
        <div className="container mx-auto px-4 max-w-5xl">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <p>
              &copy; 2026{' '}
              <a
                href="https://danielkreuzhofer.de"
                target="_blank"
                rel="noreferrer"
                className="hover:text-paper-hi transition-colors"
              >
                Daniel Kreuzhofer
              </a>
            </p>
            <BggAttribution linkHoverClassName="hover:text-paper-hi" onDark />
            <nav className="flex flex-wrap items-center justify-center gap-x-4">
              <Link to="/login" className="inline-flex items-center min-h-11 hover:text-paper-hi transition-colors">Anmelden</Link>
              <Link to="/register" className="inline-flex items-center min-h-11 hover:text-paper-hi transition-colors">Registrieren</Link>
              <Link to="/impressum" className="inline-flex items-center min-h-11 hover:text-paper-hi transition-colors">Impressum</Link>
              <Link to="/datenschutz" className="inline-flex items-center min-h-11 hover:text-paper-hi transition-colors">Datenschutz</Link>
            </nav>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default LandingPage;
