import { ReactNode, startTransition, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { BggAttribution } from './BggAttribution';
import { useAuth } from '../contexts/AuthContext';

interface AccountLayoutProps {
  children: ReactNode;
}

type NavItem = {
  path: string;
  label: string;
  adminOnly?: boolean;
  /** Hidden for `player` accounts who haven't created an event yet. */
  organizerOnly?: boolean;
};

const NAV_ITEMS: NavItem[] = [
  { path: '/events', label: 'Meine Events', organizerOnly: true },
  { path: '/meine-treffs', label: 'Meine Treffs' },
  { path: '/admin', label: 'Admin', adminOnly: true },
  { path: '/profile', label: 'Profil' },
];

export function AccountLayout({ children }: AccountLayoutProps) {
  const { account, isLoading, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  // Close the mobile menu on Escape or when tapping outside the header.
  // pointerdown, because iOS Safari sends no mouse events for plain page areas.
  useEffect(() => {
    if (!isMenuOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setIsMenuOpen(false);
      menuButtonRef.current?.focus();
    };
    const handlePointerDown = (event: PointerEvent) => {
      if (!headerRef.current?.contains(event.target as Node)) setIsMenuOpen(false);
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [isMenuOpen]);

  const isActive = (path: string) => location.pathname.startsWith(path);

  const navItems = NAV_ITEMS.filter((item) => {
    if (item.adminOnly && account?.role !== 'admin') return false;
    if (item.organizerOnly && account?.role !== 'admin' && account?.role !== 'account_owner') return false;
    return true;
  });

  const handleLogout = () => {
    setIsMenuOpen(false);
    // The router navigates inside a transition. Logging out in the same one keeps
    // AccountAuthGuard from redirecting to /login before we have left the page.
    startTransition(() => {
      logout();
      navigate('/');
    });
  };

  return (
    <div className="min-h-screen bg-paper flex flex-col">
      {/* Light organizer chrome — paper-hi with rule border-bottom, plum-deep wordmark */}
      <header
        ref={headerRef}
        className="bg-paper-hi border-b border-rule fixed top-0 left-0 right-0 z-50"
      >
        <div className="container mx-auto px-4 py-1.5 sm:py-3">
          <div className="flex items-center justify-between gap-3 min-h-[44px]">
            {/* Brand: favicon + wordmark + Organisator tag */}
            <Link
              to="/"
              className="flex items-center gap-2 sm:gap-3 hover:opacity-90 transition-opacity flex-shrink-0"
              aria-label="Brettspieltreff – Startseite"
            >
              <img
                src="/favicon.svg"
                alt=""
                aria-hidden="true"
                className="h-8 w-8 sm:h-9 sm:w-9 flex-shrink-0"
              />
              <span className="font-display text-lg sm:text-xl text-plum-deep truncate">
                Brettspieltreff
              </span>
              {account && (
                <span className="hidden sm:inline-flex wg-tag-ocean">Organisator</span>
              )}
            </Link>

            {/* Impressum and Datenschutz also use this layout for visitors without an account. */}
            {!account && !isLoading && (
              <Link to="/login" className="wg-btn-secondary">
                Anmelden
              </Link>
            )}

            {account && (
              <>
                {/* All entries fit on one line from lg upwards only. */}
                <nav aria-label="Hauptmenü" className="hidden lg:flex items-center gap-1">
                  {navItems.map((item) => (
                    <Link
                      key={item.path}
                      to={item.path}
                      aria-current={isActive(item.path) ? 'page' : undefined}
                      className={`text-sm font-bold px-3 py-1.5 rounded-md transition-colors ${
                        isActive(item.path)
                          ? 'bg-plum-50 text-plum-deep'
                          : 'text-ink-soft hover:text-ink hover:bg-paper-lo'
                      }`}
                    >
                      {item.label}
                    </Link>
                  ))}
                  <button
                    onClick={handleLogout}
                    className="text-ink-soft hover:text-ink text-sm font-bold px-3 py-1.5 rounded-md hover:bg-paper-lo transition-colors"
                  >
                    Abmelden
                  </button>
                </nav>

                <button
                  ref={menuButtonRef}
                  type="button"
                  onClick={() => setIsMenuOpen((open) => !open)}
                  aria-expanded={isMenuOpen}
                  aria-controls="account-mobile-menu"
                  className="wg-btn-ghost lg:hidden -mr-3 px-3"
                >
                  <svg
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path d={isMenuOpen ? 'M6 6l12 12M18 6L6 18' : 'M4 7h16M4 12h16M4 17h16'} />
                  </svg>
                  Menü
                </button>
              </>
            )}
          </div>
        </div>

        {account && isMenuOpen && (
          <nav
            id="account-mobile-menu"
            aria-label="Mobiles Menü"
            className="lg:hidden absolute top-full left-0 right-0 max-h-[calc(100dvh-4.5rem)] overflow-y-auto bg-paper-hi border-y border-rule shadow-floating"
          >
            <div className="container mx-auto px-1 py-2">
              {navItems.map((item) => (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setIsMenuOpen(false)}
                  aria-current={isActive(item.path) ? 'page' : undefined}
                  className={`flex items-center min-h-[48px] px-3 font-bold rounded-md transition-colors ${
                    isActive(item.path) ? 'bg-plum-50 text-plum-deep' : 'text-ink hover:bg-paper-lo'
                  }`}
                >
                  {item.label}
                </Link>
              ))}
              <div className="border-t border-rule mt-2 pt-2">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full flex items-center min-h-[48px] px-3 font-bold text-ink-soft rounded-md hover:bg-paper-lo transition-colors"
                >
                  Abmelden
                </button>
              </div>
            </div>
          </nav>
        )}
      </header>

      <main className="flex-1 container mx-auto px-4 py-6 pt-20 sm:pt-24 pb-6">
        {children}
      </main>

      <footer className="bg-paper-lo text-ink-soft py-4 text-sm">
        <div className="container mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <p>
            &copy; {new Date().getFullYear()}{' '}
            <a
              href="https://danielkreuzhofer.de"
              target="_blank"
              rel="noreferrer"
              className="underline decoration-dotted underline-offset-4 hover:text-ink"
            >
              Daniel Kreuzhofer
            </a>
          </p>
          <BggAttribution />
          <nav className="flex items-center gap-4">
            <Link to="/impressum" className="hover:text-ink transition-colors">Impressum</Link>
            <Link to="/datenschutz" className="hover:text-ink transition-colors">Datenschutz</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

export default AccountLayout;
