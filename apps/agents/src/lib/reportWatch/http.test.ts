import { describe, it, expect } from 'vitest';
import { classify } from './http.js';

describe('classify', () => {
  it('files a 403 as blocked, not as a rate limit', () => {
    expect(classify(403)).toBe('blocked');
  });

  it('keeps a 429 as a rate limit', () => {
    expect(classify(429)).toBe('rate_limit');
  });

  it('files 404 and 410 as not found, and anything else as transport', () => {
    expect(classify(404)).toBe('not_found');
    expect(classify(410)).toBe('not_found');
    expect(classify(503)).toBe('transport');
  });
});
