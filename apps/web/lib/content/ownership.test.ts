import { describe, expect, it } from 'vitest';
import { canActOn, ownerFirstName, ownerRefusal } from './ownership';

describe('canActOn', () => {
  it('lets the owner act', () => {
    expect(canActOn({ ownerId: 'tm-1', userId: 'tm-1' })).toBe(true);
  });

  it('refuses another team member', () => {
    expect(canActOn({ ownerId: 'tm-1', userId: 'tm-2' })).toBe(false);
  });

  it('lets anyone act on a shared item (no account, or the company account)', () => {
    expect(canActOn({ ownerId: null, userId: 'tm-2' })).toBe(true);
  });

  it('refuses an owned item when nobody is signed in', () => {
    expect(canActOn({ ownerId: 'tm-1', userId: null })).toBe(false);
  });
});

describe('ownerRefusal', () => {
  it('names the owner by first name', () => {
    expect(ownerRefusal('Chris Pollard')).toBe('Only Chris can change this post.');
  });

  it('still reads when the name is unknown', () => {
    expect(ownerRefusal(null)).toBe('Only the owner can change this post.');
    expect(ownerFirstName('  ')).toBe('the owner');
  });
});
