import { describe, expect, it } from 'vitest';
import { isPastDue } from './freshness';

describe('isPastDue', () => {
  it('lets a daily figure ride out a long weekend', () => {
    expect(isPastDue(4, 1)).toBe(false);
    expect(isPastDue(5, 1)).toBe(true);
  });

  it('lets a monthly print sit until the next one is published', () => {
    // October M2, dated 1 Oct, is still the newest print on 23 Dec.
    expect(isPastDue(83, 31)).toBe(false);
    expect(isPastDue(103, 31)).toBe(true);
  });

  it('allows a quarterly print a full quarter plus its release lag', () => {
    expect(isPastDue(200, 92)).toBe(false);
    expect(isPastDue(401, 92)).toBe(true);
  });

  it('never claims staleness without a cadence', () => {
    expect(isPastDue(10_000, undefined)).toBe(false);
  });
});
