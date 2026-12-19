import { afterEach, describe, expect, it, vi } from 'vitest';
import { confirmUrl } from './authLinks';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('confirmUrl', () => {
  it('points sign-in at /auth/confirm on the deployed origin', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', '');
    expect(confirmUrl()).toBe('https://minute.btreasury.com.au/auth/confirm?next=%2F');
  });

  it('carries the invitation token, encoded', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', '');
    expect(confirmUrl({ invite: 'a b/c' })).toBe(
      'https://minute.btreasury.com.au/auth/confirm?invite=a%20b%2Fc',
    );
  });

  // The templates append `&token_hash=…`, which only works after a `?`.
  it.each([undefined, 'tok'])('always carries a query string (invite: %s)', (invite) => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', '');
    const url = new URL(`${confirmUrl(invite ? { invite } : {})}&token_hash=h&type=email`);
    expect(url.pathname).toBe('/auth/confirm');
    expect(url.searchParams.get('token_hash')).toBe('h');
    expect(url.searchParams.get('type')).toBe('email');
  });

  it('uses the configured origin without doubling a trailing slash', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'http://localhost:3000/');
    expect(confirmUrl()).toBe('http://localhost:3000/auth/confirm?next=%2F');
  });

  it('never points at localhost when nothing is configured', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', '');
    expect(confirmUrl({ invite: 'tok' })).not.toContain('localhost');
  });
});
