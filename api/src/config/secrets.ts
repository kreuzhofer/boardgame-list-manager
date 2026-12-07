/** Fallback for local development. Public in the repo, so never valid in production. */
export const DEV_JWT_SECRET = 'development-jwt-secret-change-in-production';

/** Fallback in the code and value in example.env, so anyone can read it. */
export const PUBLIC_DEFAULT_ADMIN_PASSWORD = 'admin';

const EXAMPLE_ENV_JWT_SECRET = 'change-this-to-a-strong-random-string-min-32-chars';
const MIN_JWT_SECRET_LENGTH = 32;

/**
 * Whoever knows the secret can sign valid event tokens. In production the API
 * therefore refuses to start without a secret of its own.
 */
export function resolveJwtSecret(raw: string | undefined, nodeEnv: string | undefined): string {
  if (nodeEnv !== 'production') {
    return raw || DEV_JWT_SECRET;
  }

  const hint = 'Generate one with: openssl rand -hex 32';
  if (!raw || raw.trim().length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(
      `JWT_SECRET must be set to at least ${MIN_JWT_SECRET_LENGTH} characters in production. ${hint}`,
    );
  }
  if (raw === DEV_JWT_SECRET || raw === EXAMPLE_ENV_JWT_SECRET) {
    throw new Error(`JWT_SECRET is a public example value and not allowed in production. ${hint}`);
  }
  return raw;
}
