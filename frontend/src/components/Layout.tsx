/**
 * Main layout wrapper component
 * Provides consistent structure with header and main content area
 * Includes MobileBottomTabs for mobile navigation
 * Includes PullToRefresh for PWA standalone mode
 */

import { ReactNode, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { BggAttribution } from './BggAttribution';
import { Header } from './Header';
import { MobileBottomTabs } from './MobileBottomTabs';
import { PullToRefresh } from './PullToRefresh';
import type { Participant } from '../types';

interface LayoutProps {
  children: ReactNode;
  basePath?: string;
  eventName?: string;
  startsAt?: string | null;
  location?: string | null;
  participant?: Participant;
  onParticipantUpdated?: (participant: Participant) => void;
  onParticipantSwitch?: () => void;
}

export function Layout({ children, basePath, eventName, startsAt, location, participant, onParticipantUpdated, onParticipantSwitch }: LayoutProps) {
  // Default handler for when prop is not provided. onParticipantSwitch
  // is intentionally NOT defaulted — account-bound users omit it, and
  // children check its presence to decide whether to show "Wechseln" /
  // "Abmelden" affordances.
  const handleParticipantUpdated = onParticipantUpdated || (() => {});

  // Handle pull-to-refresh - reload the page
  const handleRefresh = useCallback(async () => {
    window.location.reload();
  }, []);

  return (
    <div className="min-h-screen bg-paper flex flex-col">
      <Header
        basePath={basePath}
        eventName={eventName}
        startsAt={startsAt}
        location={location}
        participant={participant}
        onParticipantUpdated={onParticipantUpdated}
        onParticipantSwitch={onParticipantSwitch}
      />
      {/* Add top padding to account for fixed header, bottom padding for mobile tabs */}
      <PullToRefresh onRefresh={handleRefresh}>
        <main className="flex-1 container mx-auto px-4 py-6 pt-[calc(4.5rem+var(--admin-bar-h,0px))] sm:pt-[calc(6rem+var(--admin-bar-h,0px))] pb-20 md:pb-6">
          {children}
        </main>
        <footer className="no-print bg-paper-lo text-ink-soft py-4 text-sm mb-16 md:mb-0">
          <div className="container mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
            <p>
              © {new Date().getFullYear()}{' '}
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
      </PullToRefresh>
      {/* Mobile Bottom Tabs - only visible on mobile */}
      <MobileBottomTabs
        basePath={basePath}
        participant={participant ?? null}
        onParticipantUpdated={handleParticipantUpdated}
        onParticipantSwitch={onParticipantSwitch}
      />
    </div>
  );
}

export default Layout;
