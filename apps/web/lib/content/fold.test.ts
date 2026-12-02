import { describe, expect, it } from 'vitest';
import { foldIndex, LINKEDIN_FOLD_CHARS } from './fold';

describe('foldIndex', () => {
  it('is null for a post that fits above the fold', () => {
    expect(foldIndex('Short post.')).toBeNull();
    expect(foldIndex('x'.repeat(LINKEDIN_FOLD_CHARS))).toBeNull();
  });

  it('breaks at the last space before the limit', () => {
    const body = `${'a'.repeat(200)} ${'b'.repeat(20)} tail`;
    expect(foldIndex(body)).toBe(200);
  });

  it('breaks at a space sitting exactly on the limit', () => {
    const body = `${'a'.repeat(210)} rest`;
    expect(foldIndex(body)).toBe(210);
  });

  it('never splits a word that straddles the limit', () => {
    const body = `${'word '.repeat(41)}straddling and more`; // 205 chars, then a word over 210
    const cut = foldIndex(body)!;
    expect(body[cut]).toBe(' ');
    expect(cut).toBeLessThanOrEqual(LINKEDIN_FOLD_CHARS);
    expect(body.slice(cut + 1).startsWith('straddling')).toBe(true);
  });

  it('treats a line break as a place to break', () => {
    const body = `${'a'.repeat(205)}\n${'b'.repeat(30)}`;
    expect(foldIndex(body)).toBe(205);
  });

  it('is null when there is nowhere to break', () => {
    expect(foldIndex('x'.repeat(300))).toBeNull();
  });
});
