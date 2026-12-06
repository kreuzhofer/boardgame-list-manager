import type { Account } from '../types/account';

/**
 * Where an account lands after signing in. Mirrors the magic-link default
 * in api/src/routes/magicLink.routes.ts.
 */
export function accountHomePath(role: Account['role']): string {
  return role === 'player' ? '/meine-treffs' : '/events';
}
