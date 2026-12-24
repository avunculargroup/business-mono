import { describe, expect, it } from 'vitest';
import { assertShortlistParsed } from './storySelection.js';

describe('assertShortlistParsed', () => {
  it('passes a shortlist that parsed', () => {
    expect(() => assertShortlistParsed({ usedFallbackValue: false })).not.toThrow();
    expect(() => assertShortlistParsed({})).not.toThrow();
  });

  it('throws when Mastra substituted the fallback, naming the finish reason', () => {
    expect(() => assertShortlistParsed({ usedFallbackValue: true, finishReason: 'tool-calls' })).toThrow(
      "Story selection failed: Rex's answer didn't match the shortlist format (finish reason: tool-calls).",
    );
  });

  it('throws without a finish reason too', () => {
    expect(() => assertShortlistParsed({ usedFallbackValue: true })).toThrow(/didn't match the shortlist format\.$/);
  });
});
