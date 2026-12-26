import { describe, it, expect } from 'vitest';
import { makeUnsubToken, readUnsubToken } from './unsubscribeToken.js';

// The same fixed token is tested in both twins, so they can't drift apart.
const FIXED = 'NwpyZWFkZXJAZXhhbXBsZS5jb20.vb_BKTzcXMnXbNCT15aGkz';

describe('unsubscribe tokens', () => {
  it('makes the same token in HQ and the agents service', () => {
    expect(makeUnsubToken(7, ' Reader@Example.com ', 'sec')).toBe(FIXED);
  });

  it('reads back the list and address it names', () => {
    expect(readUnsubToken(FIXED, 'sec')).toEqual({ listId: 7, email: 'reader@example.com' });
  });

  it('refuses a token that was altered, signed with another key, or empty', () => {
    const other = makeUnsubToken(7, 'someone@example.com', 'sec').split('.')[0];
    expect(readUnsubToken(`${other}.${FIXED.split('.')[1]}`, 'sec')).toBeNull();
    expect(readUnsubToken(FIXED, 'another-secret')).toBeNull();
    expect(readUnsubToken('', 'sec')).toBeNull();
    expect(readUnsubToken('nonsense', 'sec')).toBeNull();
  });
});
