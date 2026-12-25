import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase, type FakeSupabaseClient } from '@/test/mocks/supabase';

let fake: FakeSupabaseClient;
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => fake),
}));

import { daysAgo, getMinuteUsage, toMinuteUsage } from './minuteUsage';

const row = {
  accounts_active: 0,
  accounts_invited: 2,
  accounts_total: 2,
  active_seats: 2,
  invites_pending: 0,
  latest_sign_in_at: '2026-12-19T09:59:16Z',
  prepared_30d: 0,
  signed_in_30d: 2,
  signed_in_7d: 1,
};

beforeEach(() => {
  fake = createFakeSupabase();
});

describe('toMinuteUsage', () => {
  it('maps the summary row', () => {
    expect(toMinuteUsage(row)).toEqual({
      activeSeats: 2,
      signedIn7d: 1,
      signedIn30d: 2,
      latestSignInAt: '2026-12-19T09:59:16Z',
      accountsTotal: 2,
      accountsActive: 0,
      accountsInvited: 2,
      invitesPending: 0,
      prepared30d: 0,
    });
  });

  it('returns null with no row', () => {
    expect(toMinuteUsage(undefined)).toBeNull();
  });
});

describe('daysAgo', () => {
  const now = new Date('2026-12-23T06:00:00Z');

  it('speaks in whole days', () => {
    expect(daysAgo('2026-12-23T01:00:00Z', now)).toBe('today');
    expect(daysAgo('2026-12-22T01:00:00Z', now)).toBe('yesterday');
    expect(daysAgo('2026-12-19T09:59:16Z', now)).toBe('3 days ago');
  });

  it('returns null for no date', () => {
    expect(daysAgo(null, now)).toBeNull();
  });
});

describe('getMinuteUsage', () => {
  it('reads the team-only summary function', async () => {
    fake.rpc.mockResolvedValue({ data: [row], error: null });
    const usage = await getMinuteUsage();
    expect(fake.rpc).toHaveBeenCalledWith('minute_usage_summary');
    expect(usage?.signedIn7d).toBe(1);
  });

  it('returns null when the function refuses or fails', async () => {
    fake.rpc.mockResolvedValue({ data: null, error: { message: 'permission denied' } });
    expect(await getMinuteUsage()).toBeNull();
  });
});
