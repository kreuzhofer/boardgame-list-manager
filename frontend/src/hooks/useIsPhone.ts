import { useSyncExternalStore } from 'react';

/** Same range in which MobileBottomTabs is visible (below Tailwind's `md`). */
const PHONE_QUERY = '(max-width: 767px)';

function subscribe(onChange: () => void) {
  const mediaQuery = window.matchMedia(PHONE_QUERY);
  mediaQuery.addEventListener('change', onChange);
  return () => mediaQuery.removeEventListener('change', onChange);
}

/**
 * For content that differs on phones. Use Tailwind breakpoints for pure styling.
 */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(PHONE_QUERY).matches);
}
