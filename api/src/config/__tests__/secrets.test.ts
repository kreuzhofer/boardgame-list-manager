import fs from 'fs';
import path from 'path';
import { DEV_JWT_SECRET, resolveJwtSecret } from '../secrets';

const STRONG_SECRET = '0123456789abcdef0123456789abcdef';

describe('resolveJwtSecret', () => {
  describe('in production', () => {
    it.each([
      ['missing', undefined],
      ['empty', ''],
      ['only spaces', ' '.repeat(40)],
      ['shorter than 32 characters', STRONG_SECRET.slice(1)],
      ['the development fallback', DEV_JWT_SECRET],
    ])('refuses a secret that is %s', (_label, raw) => {
      expect(() => resolveJwtSecret(raw, 'production')).toThrow(/JWT_SECRET/);
    });

    it('refuses the placeholder that example.env ships', () => {
      const exampleEnv = fs.readFileSync(path.resolve(__dirname, '../../../../example.env'), 'utf8');
      const placeholder = /^JWT_SECRET=(.+)$/m.exec(exampleEnv)?.[1];

      expect(placeholder).toBeTruthy();
      expect(() => resolveJwtSecret(placeholder, 'production')).toThrow(/JWT_SECRET/);
    });

    it('never repeats the rejected secret in the error', () => {
      expect(() => resolveJwtSecret('my-short-secret', 'production')).toThrow(
        expect.objectContaining({ message: expect.not.stringContaining('my-short-secret') }),
      );
    });

    it('accepts a secret of 32 characters', () => {
      expect(resolveJwtSecret(STRONG_SECRET, 'production')).toBe(STRONG_SECRET);
    });
  });

  describe('outside production', () => {
    it.each([undefined, ''])('falls back to the development secret for %p', (raw) => {
      expect(resolveJwtSecret(raw, undefined)).toBe(DEV_JWT_SECRET);
    });

    it('uses the configured secret', () => {
      expect(resolveJwtSecret('short', 'development')).toBe('short');
    });
  });
});

describe('config', () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
  });

  const loadConfig = (env: Record<string, string>) => {
    process.env = { ...originalEnv, ...env };
    jest.isolateModules(() => {
      require('../index');
    });
  };

  it('does not load in production with an empty JWT_SECRET', () => {
    expect(() => loadConfig({ NODE_ENV: 'production', JWT_SECRET: '' })).toThrow(/JWT_SECRET/);
  });

  it('loads in production with a strong JWT_SECRET', () => {
    expect(() => loadConfig({ NODE_ENV: 'production', JWT_SECRET: STRONG_SECRET })).not.toThrow();
  });
});
