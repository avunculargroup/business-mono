import { createClient } from '@/lib/supabase/server';

/**
 * Minute usage, from Minute's own tables via `minute_usage_summary()`.
 *
 * Minute doesn't run Vercel Analytics, and page views would say little for an
 * invite-only app with a handful of seats anyway. What matters is whether the
 * people invited are signing in, and that lives in auth.users — hence the
 * team-only SECURITY DEFINER function, which returns counts and no names.
 */

export interface MinuteUsage {
  activeSeats: number;
  signedIn7d: number;
  signedIn30d: number;
  latestSignInAt: string | null;
  accountsTotal: number;
  accountsActive: number;
  accountsInvited: number;
  invitesPending: number;
  prepared30d: number;
}

interface SummaryRow {
  accounts_active: number;
  accounts_invited: number;
  accounts_total: number;
  active_seats: number;
  invites_pending: number;
  latest_sign_in_at: string | null;
  prepared_30d: number;
  signed_in_30d: number;
  signed_in_7d: number;
}

export function toMinuteUsage(row: SummaryRow | undefined | null): MinuteUsage | null {
  if (!row || typeof row.active_seats !== 'number') return null;
  return {
    activeSeats: row.active_seats,
    signedIn7d: row.signed_in_7d,
    signedIn30d: row.signed_in_30d,
    latestSignInAt: row.latest_sign_in_at,
    accountsTotal: row.accounts_total,
    accountsActive: row.accounts_active,
    accountsInvited: row.accounts_invited,
    invitesPending: row.invites_pending,
    prepared30d: row.prepared_30d,
  };
}

/** "today", "yesterday", "5 days ago" — whole days, which is all a sign-in date needs. */
export function daysAgo(iso: string | null, now: Date = new Date()): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const days = Math.floor((now.getTime() - ms) / (24 * 60 * 60 * 1000));
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}

export async function getMinuteUsage(): Promise<MinuteUsage | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('minute_usage_summary');
  if (error) {
    if (process.env.NODE_ENV !== 'test') {
      console.warn(`[minuteUsage] unavailable — ${error.message}`);
    }
    return null;
  }
  return toMinuteUsage(data?.[0]);
}
