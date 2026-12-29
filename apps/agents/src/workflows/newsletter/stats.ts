/**
 * How a sent issue of The Treasury Block did, and who joined or left its list.
 *
 * The pure half of the newsletter stats poller (listeners/newsletterStats.ts):
 * which sent campaign a draft became, when an issue is due a fresh read, and
 * the rows the database gets. Nothing here calls Mailjet or Supabase.
 */
import type { CampaignCounters, CampaignDraftInfo, CampaignSummary, LinkClicks, ListMember } from '../../lib/mailjet.js';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Hourly for the first week after the send, then daily until a month after that. */
export const HOURLY_FOR_MS = 7 * DAY_MS;
export const READ_FOR_MS = 37 * DAY_MS;
/** The most-clicked links kept per issue. */
export const MAX_LINKS = 10;

/**
 * When the issue went out: the send press, or the scheduled time once it has
 * passed. Null while it hasn't gone.
 */
export function sentAtOf(
  run: { mailjet_sent_at: string | null; mailjet_scheduled_for: string | null },
  now: Date,
): string | null {
  if (run.mailjet_sent_at) return run.mailjet_sent_at;
  if (run.mailjet_scheduled_for && Date.parse(run.mailjet_scheduled_for) <= now.getTime()) return run.mailjet_scheduled_for;
  return null;
}

/** Whether an issue sent at `sentAt` and last read at `readAt` (null: never) is due a read now. */
export function dueForRead(sentAt: string, readAt: string | null, now: Date): boolean {
  const age = now.getTime() - Date.parse(sentAt);
  if (Number.isNaN(age) || age < 0 || age > READ_FOR_MS) return false;
  if (!readAt) return true;
  const since = now.getTime() - Date.parse(readAt);
  if (Number.isNaN(since)) return true;
  // A read taken in the first week still counts as hourly, so the switch to daily is clean.
  return since >= (age <= HOURLY_FOR_MS ? HOUR_MS : DAY_MS) - 60 * 1000;
}

/**
 * The campaign a draft became when it was sent. Mailjet's campaign carries the
 * draft's id as NewsLetterID; the draft's own CampaignID is deprecated and often
 * 0, so it is only a fallback, and last of all the same subject nearest the send.
 */
export function findSentCampaign(
  draft: CampaignDraftInfo,
  campaigns: readonly CampaignSummary[],
  sentAt: string,
): number | null {
  const byDraft = campaigns.find((c) => c.newsletterId === draft.id);
  if (byDraft) return byDraft.id;
  if (draft.campaignId) return draft.campaignId;
  const target = Date.parse(sentAt);
  const sameSubject = campaigns
    .filter((c) => draft.subject !== '' && c.subject === draft.subject)
    .sort((a, b) => Math.abs(Date.parse(a.sentAt ?? '') - target) - Math.abs(Date.parse(b.sentAt ?? '') - target));
  return sameSubject[0]?.id ?? null;
}

/**
 * The links worth showing, as a reader would know them. A reader's own
 * unsubscribe link carries their address in its token, so it is never kept,
 * and every other link loses its query string (tracking, and anything else
 * personal) before it is saved.
 */
export function publicLinks(links: readonly LinkClicks[]): LinkClicks[] {
  const merged = new Map<string, LinkClicks>();
  for (const link of links) {
    let url: URL;
    try {
      url = new URL(link.url);
    } catch {
      continue;
    }
    if (/\/unsubscribe\b/i.test(url.pathname) || /unsub/i.test(url.search)) continue;
    const clean = `${url.origin}${url.pathname}`;
    const seen = merged.get(clean);
    if (seen) merged.set(clean, { url: clean, people: seen.people + link.people, clicks: seen.clicks + link.clicks });
    else merged.set(clean, { url: clean, people: link.people, clicks: link.clicks });
  }
  return [...merged.values()].sort((a, b) => b.people - a.people || b.clicks - a.clicks);
}

export interface IssueStatsRow {
  run_id: string;
  mailjet_campaign_id: number;
  list_id: number | null;
  list_name: string | null;
  sent_at: string;
  sent: number;
  delivered: number;
  opened: number;
  clicked: number;
  bounced: number;
  blocked: number;
  spam: number;
  unsubscribed: number;
  links: LinkClicks[];
  read_error: null;
  read_at: string;
}

export function issueStatsRow(args: {
  runId: string;
  campaignId: number;
  listId: number | null;
  listName: string | null;
  sentAt: string;
  counters: CampaignCounters;
  links: readonly LinkClicks[];
  now: Date;
}): IssueStatsRow {
  const c = args.counters;
  const bounced = c.hardBounced + c.softBounced;
  return {
    run_id: args.runId,
    mailjet_campaign_id: args.campaignId,
    list_id: args.listId,
    list_name: args.listName,
    sent_at: args.sentAt,
    sent: c.sent,
    // Mailjet counts a bounced message as sent; what reached an inbox is the rest.
    delivered: Math.max(0, c.sent - bounced),
    opened: c.opened,
    clicked: c.clicked,
    bounced,
    blocked: c.blocked,
    spam: c.spam,
    unsubscribed: c.unsubscribed,
    links: publicLinks(args.links).slice(0, MAX_LINKS),
    read_error: null,
    read_at: args.now.toISOString(),
  };
}

export interface SubscriberEventRow {
  list_id: number;
  list_name: string | null;
  email: string;
  kind: 'joined' | 'left';
  occurred_at: string;
}

/**
 * One row per join and per leave the list shows. A contact added without a
 * subscribe date (an import, or by hand) has no join to record.
 */
export function subscriberEvents(listId: number, listName: string | null, members: readonly ListMember[]): SubscriberEventRow[] {
  const rows: SubscriberEventRow[] = [];
  for (const m of members) {
    if (m.subscribedAt) rows.push({ list_id: listId, list_name: listName, email: m.email, kind: 'joined', occurred_at: m.subscribedAt });
    if (m.isUnsubscribed && m.unsubscribedAt) {
      rows.push({ list_id: listId, list_name: listName, email: m.email, kind: 'left', occurred_at: m.unsubscribedAt });
    }
  }
  return rows;
}
