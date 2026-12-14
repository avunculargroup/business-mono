import { describe, it, expect } from 'vitest';
import { fill } from './fill';
import { CLIENT_EDITIONS } from './index';

describe('fill', () => {
  it('replaces every token with its value', () => {
    expect(fill('{count} of {total}', { count: 4, total: 9 })).toBe('4 of 9');
  });

  it('leaves a string with no tokens alone', () => {
    expect(fill('No tokens here.', {})).toBe('No tokens here.');
  });

  it('throws on a token with no value, so it is never shown', () => {
    expect(() => fill('{count} lines', {})).toThrow('{count}');
  });

  it('fills the Prepare template lede', () => {
    const lede = fill(CLIENT_EDITIONS.corporate.copy.ledes.prepareTemplate, { count: 4 });
    expect(lede.startsWith('4 lines of enquiry.')).toBe(true);
  });
});
