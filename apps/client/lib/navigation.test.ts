import { describe, it, expect } from 'vitest';
import {
  PRIMARY,
  REFERENCE_GROUPS,
  REFERENCE_SECTIONS,
  isReferencePath,
  primaryFor,
  referenceSectionFor,
} from './navigation';

describe('primaryFor', () => {
  it.each([
    ['/', 'brief'],
    ['/reference', 'reference'],
    ['/indicators', 'reference'],
    ['/signals', 'reference'],
    ['/register', 'reference'],
    ['/register/locate-technologies', 'reference'],
    ['/library', 'reference'],
    ['/prepare', 'prepare'],
    ['/prepare/board-paper', 'prepare'],
    ['/account', 'account'],
    ['/account/seats', 'account'],
    ['/account/how-we-make-money', 'account'],
  ] as const)('%s belongs to %s', (pathname, key) => {
    expect(primaryFor(pathname)).toBe(key);
  });

  it('treats only exactly / as the Brief', () => {
    expect(primaryFor('/nowhere')).toBeNull();
  });

  it('matches on segment boundaries, not on a bare prefix', () => {
    // The old nav used `startsWith`, which would mark Register current here.
    expect(primaryFor('/registers')).toBeNull();
    expect(primaryFor('/preparedness')).toBeNull();
    expect(primaryFor('/references')).toBeNull();
    expect(isReferencePath('/registers')).toBe(false);
  });
});

describe('referenceSectionFor', () => {
  it('returns null for the hub itself', () => {
    expect(referenceSectionFor('/reference')).toBeNull();
    expect(isReferencePath('/reference')).toBe(true);
  });

  it('finds the section for a sub-path', () => {
    expect(referenceSectionFor('/register/locate-technologies')?.href).toBe('/register');
    expect(referenceSectionFor('/editions/2026-12-01')?.href).toBe('/editions');
  });

  it('returns null outside Reference', () => {
    expect(referenceSectionFor('/')).toBeNull();
    expect(referenceSectionFor('/prepare')).toBeNull();
    expect(referenceSectionFor('/registers')).toBeNull();
  });
});

describe('the configuration', () => {
  it('has four primary places, Brief first', () => {
    expect(PRIMARY.map((p) => p.label)).toEqual(['The Brief', 'Reference', 'Prepare', 'Account']);
  });

  it('puts every section in a group that exists', () => {
    const groups = new Set(REFERENCE_GROUPS.map((g) => g.key));
    for (const section of REFERENCE_SECTIONS) expect(groups.has(section.group)).toBe(true);
  });

  it('has no Directory: it was removed from both editions', () => {
    expect(REFERENCE_SECTIONS.map((s) => s.href)).not.toContain('/directory');
    expect(isReferencePath('/directory')).toBe(false);
  });
});
