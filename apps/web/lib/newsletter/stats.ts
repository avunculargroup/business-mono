import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@platform/db';

/**
 * How each sent issue of The Treasury Block did, and who joined or left its
 * list, as the agents saved them from Mailjet (newsletter_issue_stats and
 * newsletter_subscriber_events). HQ only reads these tables; it never calls
 * Mailjet for them.
 */

/** The pane that shows them: `/content?stage=published&item=newsletter-stats`. */
export const NEWSLETTER_STATS_ITEM = 'newsletter-stats';

export interface IssueLink {
  url: string;
  people: number;
  clicks: number;
}

export interface IssueStats {
  runId: string;
  publicationName: string | null;
  listId: number | null;
  listName: string | null;
  sentAt: string | null;
  sent: number;
  delivered: number;
  opened: number;
  clicked: number;
  bounced: number;
  blocked: number;
  spam: number;
  unsubscribed: number;
  links: IssueLink[];
  readError: string | null;
  readAt: string;
}

export interface SubscriberChange {
  listId: number | null;
  email: string;
  kind: 'joined' | 'left';
  occurredAt: string;
  listName: string | null;
}

/** A test send goes to a list whose name says so, like Dev Testing. */
export function isTestList(listName: string | null): boolean {
  return listName !== null && /\btest/i.test(listName);
}

/** "6.1%", "41%", or an en dash while nothing was delivered. */
export function rate(part: number, whole: number): string {
  if (whole <= 0) return '–';
  const pct = (part / whole) * 100;
  return `${pct >= 10 || pct === 0 ? Math.round(pct) : pct.toFixed(1)}%`;
}

const count = new Intl.NumberFormat('en-AU');
export const formatCount = (n: number) => count.format(n);

/** "5 January 2027", in Melbourne. */
export function issueDate(iso: string | null): string {
  if (!iso) return 'Not sent yet';
  return new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Australia/Melbourne' });
}

/** "5 Jan", in Melbourne. */
export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'Australia/Melbourne' });
}

/** "Read just now", "Read 12 min ago", "Read 3 hours ago", "Read 2 days ago". */
export function readAgo(iso: string, now: Date): string {
  const minutes = Math.max(0, Math.round((now.getTime() - Date.parse(iso)) / 60_000));
  if (minutes < 1) return 'Read just now';
  if (minutes < 60) return `Read ${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Read ${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  const days = Math.round(hours / 24);
  return `Read ${days} ${days === 1 ? 'day' : 'days'} ago`;
}

/** A link as a reader would know it: the site and path, without the tracking. */
export function linkLabel(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/$/, '');
    const label = `${u.hostname.replace(/^www\./, '')}${path}`;
    return label.length > 60 ? `${label.slice(0, 59)}…` : label;
  } catch {
    return url;
  }
}

/**
 * The issue a leave came after: the latest one sent to the same list before
 * it, a test send included when the leave was from the test list. A change
 * with no list id falls back to the latest issue sent to a real list.
 */
export function issueBefore(at: string, issues: readonly IssueStats[], listId: number | null = null): IssueStats | null {
  const t = Date.parse(at);
  let best: IssueStats | null = null;
  for (const issue of issues) {
    if (!issue.sentAt) continue;
    if (listId !== null ? issue.listId !== listId : isTestList(issue.listName)) continue;
    const s = Date.parse(issue.sentAt);
    if (s <= t && (!best || s > Date.parse(best.sentAt!))) best = issue;
  }
  return best;
}

/**
 * Unsubscribes after each issue. Mailjet counts only the ones made through its
 * own link, and The Treasury Block uses HQ's unsubscribe page, so the leaves on
 * the issue's list between its send and the next send to that list count too.
 * The higher of the two is shown, so nothing is counted twice.
 */
export function withLeaves(issues: readonly IssueStats[], leaves: readonly SubscriberChange[]): IssueStats[] {
  return issues.map((issue) => {
    const counted = leaves.filter(
      (c) => c.kind === 'left' && c.listId !== null && c.listId === issue.listId && issueBefore(c.occurredAt, issues, c.listId)?.runId === issue.runId,
    ).length;
    return counted > issue.unsubscribed ? { ...issue, unsubscribed: counted } : issue;
  });
}

/** The newest issue sent to the real list, for the dashboard. */
export function latestRealIssue(issues: readonly IssueStats[]): IssueStats | null {
  return issues.find((i) => i.sentAt && !isTestList(i.listName) && i.readError === null) ?? null;
}

function toLinks(value: unknown): IssueLink[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((l) => l as Record<string, unknown>)
    .filter((l) => typeof l['url'] === 'string')
    // A reader's own unsubscribe link carries their address; never show one.
    .filter((l) => !/\/unsubscribe\b/i.test(String(l['url'])))
    .map((l) => ({ url: String(l['url']), people: Number(l['people'] ?? 0) || 0, clicks: Number(l['clicks'] ?? 0) || 0 }));
}

type Client = SupabaseClient<Database>;

/** Sent issues, newest first, with the leaves after each counted in. */
export async function loadIssueStats(supabase: Client, limit = 30): Promise<IssueStats[]> {
  const issues = await loadIssueRows(supabase, limit);
  const oldest = issues.reduce<string | null>((min, i) => (i.sentAt && (!min || i.sentAt < min) ? i.sentAt : min), null);
  if (!oldest) return issues;
  const { data } = await supabase
    .from('newsletter_subscriber_events')
    .select('list_id, email, kind, occurred_at, list_name')
    .eq('kind', 'left')
    .gte('occurred_at', oldest);
  return withLeaves(issues, (data ?? []).map(toChange));
}

function toChange(row: { list_id: number | null; email: string; kind: string; occurred_at: string; list_name: string | null }): SubscriberChange {
  return {
    listId: row.list_id,
    email: row.email,
    kind: row.kind === 'left' ? 'left' : 'joined',
    occurredAt: row.occurred_at,
    listName: row.list_name,
  };
}

async function loadIssueRows(supabase: Client, limit: number): Promise<IssueStats[]> {
  const { data, error } = await supabase
    .from('newsletter_issue_stats')
    .select('*, newsletter_runs(publication_name)')
    .order('sent_at', { ascending: false, nullsFirst: false })
    .limit(limit);
  if (error || !data) return [];
  return data.map((row) => {
    const run = row.newsletter_runs as { publication_name: string | null } | null;
    return {
      runId: row.run_id,
      publicationName: run?.publication_name ?? null,
      listId: row.list_id,
      listName: row.list_name,
      sentAt: row.sent_at,
      sent: row.sent,
      delivered: row.delivered,
      opened: row.opened,
      clicked: row.clicked,
      bounced: row.bounced,
      blocked: row.blocked,
      spam: row.spam,
      unsubscribed: row.unsubscribed,
      links: toLinks(row.links),
      readError: row.read_error,
      readAt: row.read_at,
    };
  });
}

/** Joins and leaves, newest first. */
export async function loadSubscriberChanges(supabase: Client, limit = 50): Promise<SubscriberChange[]> {
  const { data, error } = await supabase
    .from('newsletter_subscriber_events')
    .select('list_id, email, kind, occurred_at, list_name')
    .order('occurred_at', { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  return data.map(toChange);
}
