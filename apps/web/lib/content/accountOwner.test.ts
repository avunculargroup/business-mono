import { describe, expect, it } from 'vitest';
import { accountOwner, platformLabel, variantLabel } from './accountOwner';

describe('accountOwner', () => {
  it('strips a trailing platform suffix', () => {
    expect(accountOwner('Chris (LinkedIn)')).toBe('Chris');
    expect(accountOwner('Chris (X)')).toBe('Chris');
    expect(accountOwner('BTS — Company (LinkedIn)')).toBe('BTS — Company');
  });

  it('leaves a name with no platform suffix alone', () => {
    expect(accountOwner('Carri')).toBe('Carri');
    // Only a trailing suffix is a platform; a bracket mid-name is part of it.
    expect(accountOwner('Chris (X) Pollard')).toBe('Chris (X) Pollard');
  });

  it('only strips the platforms accounts are named for', () => {
    expect(accountOwner('Chris (Threads)')).toBe('Chris (Threads)');
  });

  it('calls a missing account Unassigned', () => {
    expect(accountOwner(null)).toBe('Unassigned');
    expect(accountOwner(undefined)).toBe('Unassigned');
    expect(accountOwner('  ')).toBe('Unassigned');
  });
});

describe('variantLabel', () => {
  it('names the owner and the platform', () => {
    expect(variantLabel({ accountName: 'Chris (LinkedIn)', platform: 'linkedin', type: 'linkedin' })).toBe(
      'Chris · LinkedIn',
    );
    expect(variantLabel({ accountName: 'Chris (X)', platform: 'twitter_x', type: 'twitter_x' })).toBe('Chris · X');
  });

  it('falls back to the item type when no account names a platform', () => {
    expect(variantLabel({ accountName: null, platform: null, type: 'twitter_x' })).toBe('Unassigned · X');
    expect(platformLabel(null, 'newsletter')).toBe('Newsletter');
  });
});
