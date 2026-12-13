import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ClientDataContext } from '@platform/data';
import { fakeClientRepositories, withEmptyReads } from '@/test/mocks/repositories';

const redirect = vi.fn((to: string) => {
  throw new Error(`NEXT_REDIRECT ${to}`);
});
vi.mock('next/navigation', () => ({ redirect: (to: string) => redirect(to) }));

let repositories: ClientDataContext;
vi.mock('@/lib/repositories', async () => {
  const actual = await vi.importActual<typeof import('@/lib/repositories')>('@/lib/repositories');
  return { ...actual, requireClientRepositories: vi.fn(async () => repositories) };
});

import { requireClientEdition } from './resolve';
import { CLIENT_EDITIONS } from './index';

beforeEach(() => {
  redirect.mockClear();
});

describe('requireClientEdition', () => {
  it.each(['corporate', 'smsf'] as const)('returns the %s edition for a %s session', async (key) => {
    repositories = fakeClientRepositories(key);
    await expect(requireClientEdition()).resolves.toBe(CLIENT_EDITIONS[key]);
    expect(redirect).not.toHaveBeenCalled();
  });

  it('redirects a null session to /no-access and never falls back', async () => {
    repositories = withEmptyReads(fakeClientRepositories(), {
      session: { current: async () => null },
    });
    await expect(requireClientEdition()).rejects.toThrow('NEXT_REDIRECT /no-access');
    expect(redirect).toHaveBeenCalledWith('/no-access');
  });
});
