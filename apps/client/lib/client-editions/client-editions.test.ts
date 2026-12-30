import { describe, it, expect } from 'vitest';
import type { PageKey, RouteKey } from './types';
import { CLIENT_EDITIONS, allows, routeFor, toClientEdition } from './index';

const PAGE_KEYS: PageKey[] = [
  'editions',
  'indicators',
  'signals',
  'register',
  'library',
  'glossary',
  'law',
  'reports',
  'reference',
  'prepare',
  'prepareTemplate',
  'account',
  'howWeMakeMoney',
  'help',
  'notInEdition',
];

const ALL_ROUTES: RouteKey[] = [
  'brief',
  'editions',
  'indicators',
  'signals',
  'register',
  'library',
  'glossary',
  'law',
  'reports',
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

  it('gives corporate every route', () => {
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

  it('differs between editions only where the job differs', () => {
    const { corporate, smsf } = CLIENT_EDITIONS;
    const differs: PageKey[] = ['signals', 'library', 'prepare', 'prepareTemplate'];
    for (const key of PAGE_KEYS) {
      if (differs.includes(key)) expect(smsf.copy.ledes[key], key).not.toBe(corporate.copy.ledes[key]);
      else expect(smsf.copy.ledes[key], key).toBe(corporate.copy.ledes[key]);
    }
    expect(smsf.copy.notes.prepareStorage).not.toBe(corporate.copy.notes.prepareStorage);
  });

  it.each(Object.values(CLIENT_EDITIONS))('$key has every empty state and note filled in', (edition) => {
    for (const [key, state] of Object.entries(edition.copy.emptyStates)) {
      expect(state.headline, key).toMatch(/\S/);
      expect(state.detail, key).toMatch(/\S/);
    }
    for (const [key, note] of Object.entries(edition.copy.notes)) {
      expect(note, key).toMatch(/\S/);
    }
    for (const section of edition.copy.howWeMakeMoney) {
      expect(section.heading).toMatch(/\S/);
      expect(section.body, section.heading).toMatch(/\S/);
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
    ['/glossary', 'glossary'],
    ['/glossary/mayer-multiple', 'glossary'],
    ['/law', 'law'],
    ['/law/sole-purpose-test', 'law'],
    ['/reports', 'reports'],
    ['/reports/bis-quarterly-review-december-2026', 'reports'],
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
