import { describe, it, expect } from 'vitest';
import { maskEmail } from './maskEmail';

describe('maskEmail', () => {
  it('keeps the first letter and the domain', () => {
    expect(maskEmail('chris@example.com')).toBe('c****@example.com');
    expect(maskEmail('a@example.com')).toBe('a*@example.com');
  });
});
