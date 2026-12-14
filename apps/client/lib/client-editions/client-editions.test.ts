import { describe, it, expect } from 'vitest';
import type { PageKey, RouteKey } from './types';
import { CLIENT_EDITIONS, allows, routeFor, toClientEdition } from './index';

const PAGE_KEYS: PageKey[] = [
  'editions',
  'indicators',
  'signals',
  'register',
  'library',
  'reference',
  'prepare',
  'prepareTemplate',
  'account',
  'notInEdition',
];

const ALL_ROUTES: RouteKey[] = [
  'brief',
  'editions',
  'indicators',
  'signals',
  'register',
  'library',
  'prepare',
  'account',
];

describe('CLIENT_EDITIONS', () => {
  it.each(Object.values(CLIENT_EDITIONS))('$key has a non-empty lede for every page', (edition) => {
    for (const key of PAGE_KEYS) {
      expect(edition.copy.ledes[key], key).toMatch(/\S/);
    }
  });

  it('keys each edition by its own client_type', () => {
    for (const [key, edition] of Object.entries(CLIENT_EDITIONS)) {
      expect(edition.key).toBe(key);
    }
  });

  it('gives corporate all eight routes', () => {
    expect([...CLIENT_EDITIONS.corporate.routes].sort()).toEqual([...ALL_ROUTES].sort());
  });

  it('gives smsf every route except the Register', () => {
    expect(CLIENT_EDITIONS.smsf.routes).not.toContain('register');
    expect([...CLIENT_EDITIONS.smsf.routes].sort()).toEqual(
      ALL_ROUTES.filter((route) => route !== 'register').sort(),
    );
    expect(allows(CLIENT_EDITIONS.smsf, 'register')).toBe(false);
    expect(allows(CLIENT_EDITIONS.corporate, 'register')).toBe(true);
  });

  it('differs between editions only where it should: the Library lede', () => {
    const { corporate, smsf } = CLIENT_EDITIONS;
    expect(corporate.copy.ledes.library).not.toBe(smsf.copy.ledes.library);
    for (const key of PAGE_KEYS.filter((page) => page !== 'library')) {
      expect(smsf.copy.ledes[key], key).toBe(corporate.copy.ledes[key]);
    }
  });

  it('is serialisable, so the server layout can pass it to client components', () => {
    for (const edition of Object.values(CLIENT_EDITIONS)) {
      expect(JSON.parse(JSON.stringify(edition))).toEqual(edition);
    }
  });
});

describe('toClientEdition', () => {
  it.each([undefined, null, '', 'both', 'Corporate'])('returns null for %j', (value) => {
    expect(toClientEdition(value)).toBeNull();
  });

  it('returns the config for a known key', () => {
    expect(toClientEdition('smsf')).toBe(CLIENT_EDITIONS.smsf);
    expect(toClientEdition('corporate')).toBe(CLIENT_EDITIONS.corporate);
  });
});

describe('routeFor', () => {
  it.each([
    ['/', 'brief'],
    ['/editions', 'editions'],
    ['/editions/2026-12-01', 'editions'],
    ['/indicators', 'indicators'],
    ['/signals', 'signals'],
    ['/register', 'register'],
    ['/register/locate-technologies', 'register'],
    ['/library', 'library'],
    ['/prepare/board-paper', 'prepare'],
    ['/account', 'account'],
    ['/account/how-we-make-money', 'account'],
  ] as const)('%s is %s', (pathname, key) => {
    expect(routeFor(pathname)).toBe(key);
  });

  it.each(['/registers', '/reference', '/disclosure', '/logout', '/no-access', '/not-in-edition', '/nowhere'])(
    '%s has no route',
    (pathname) => {
      expect(routeFor(pathname)).toBeNull();
    },
  );
});
