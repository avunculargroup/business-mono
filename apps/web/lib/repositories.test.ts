import { describe, it, expect, vi, beforeEach } from 'vitest';

// React's server `cache()` only dedupes inside a request scope, which a test
// does not have. Stand it in with a plain memoiser: what this file checks is
// that every server-render caller goes through the one memoised function.
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    cache: <T extends (...args: never[]) => unknown>(fn: T) => {
      let hit: { value: ReturnType<T> } | undefined;
      return ((...args: Parameters<T>) => (hit ??= { value: fn(...args) as ReturnType<T> }).value) as T;
    },
  };
});

const getUser = vi.fn(async () => ({ data: { user: { id: 'director-1' } } }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({ auth: { getUser } })),
}));

describe('getPrincipal', () => {
  beforeEach(() => {
    vi.resetModules();
    getUser.mockClear();
  });

  it('makes one auth call however many times a render asks', async () => {
    const { getPrincipal, getRepositories } = await import('./repositories');

    const [a, b] = await Promise.all([getPrincipal(), getPrincipal()]);
    await getRepositories();

    expect(a).toEqual({ kind: 'team', userId: 'director-1' });
    expect(b).toBe(a);
    expect(getUser).toHaveBeenCalledTimes(1);
  });

  it('is null when signed out', async () => {
    getUser.mockResolvedValueOnce({ data: { user: null } } as never);
    const { getPrincipal } = await import('./repositories');

    expect(await getPrincipal()).toBeNull();
  });
});
