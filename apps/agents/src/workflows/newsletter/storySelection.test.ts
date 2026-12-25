import { describe, expect, it } from 'vitest';
import { answerPreview, assertShortlistParsed, hasOverallScore, missingDraftReview } from './storySelection.js';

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

describe('hasOverallScore', () => {
  it('accepts a real 1-10 score', () => {
    expect(hasOverallScore({ overall_score: 7 })).toBe(true);
    expect(hasOverallScore({ overall_score: 1 })).toBe(true);
  });

  it('rejects a missing, null, zero or non-number score', () => {
    expect(hasOverallScore({})).toBe(false);
    expect(hasOverallScore({ overall_score: null })).toBe(false);
    expect(hasOverallScore({ overall_score: 0 })).toBe(false);
    expect(hasOverallScore({ overall_score: '8' })).toBe(false);
    expect(hasOverallScore(null)).toBe(false);
    expect(hasOverallScore(undefined)).toBe(false);
  });
});

describe('answerPreview', () => {
  it('keeps the finish reason and the start of the answer', () => {
    const out = answerPreview({ finishReason: 'length', text: 'x'.repeat(5000) });
    expect(out.finishReason).toBe('length');
    expect(out.answer).toHaveLength(4000);
  });

  it('leaves the answer out when there is no text', () => {
    expect(answerPreview({ finishReason: 'stop' })).toEqual({ finishReason: 'stop', answer: undefined });
  });
});

describe('missingDraftReview', () => {
  it('has no score, so the gate never reads it as a review', () => {
    const review = missingDraftReview('s1');
    expect(review.story_id).toBe('s1');
    expect(hasOverallScore(review)).toBe(false);
    expect(review.revised_draft).toBeUndefined();
  });
});
