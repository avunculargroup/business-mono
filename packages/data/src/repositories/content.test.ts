import { describe, expect, it } from 'vitest';
import { contentExcerpt, EXCERPT_MAX_CHARS } from './content';

describe('contentExcerpt', () => {
  it('stops at the first blank line', () => {
    expect(contentExcerpt('The hook.\nStill the hook.\n\nThe second paragraph.')).toBe(
      'The hook.\nStill the hook.',
    );
  });

  it('treats a blank line holding whitespace as a break', () => {
    expect(contentExcerpt('First.\n   \nSecond.')).toBe('First.');
  });

  it('cuts a long opening paragraph to the limit, ending in an ellipsis', () => {
    const excerpt = contentExcerpt('word '.repeat(100));
    expect(excerpt!.length).toBeLessThanOrEqual(EXCERPT_MAX_CHARS);
    expect(excerpt!.endsWith('…')).toBe(true);
  });

  it('leaves a paragraph of exactly the limit whole', () => {
    const body = 'x'.repeat(EXCERPT_MAX_CHARS);
    expect(contentExcerpt(body)).toBe(body);
  });

  it('skips leading blank lines', () => {
    expect(contentExcerpt('\n\nOpening.\n\nNext.')).toBe('Opening.');
  });

  it('is null for an empty or missing body', () => {
    expect(contentExcerpt(null)).toBeNull();
    expect(contentExcerpt('')).toBeNull();
    expect(contentExcerpt('   \n\n  ')).toBeNull();
  });
});
