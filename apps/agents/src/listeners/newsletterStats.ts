/**
 * Newsletter stats poller.
 *
 * Every 15 minutes, saves who joined or left The Treasury Block's Mailjet list
 * (newsletter_subscriber_events), and refreshes the figures of each sent issue
 * that is due a read (newsletter_issue_stats): hourly for a week after the
 * send, then daily for a month. HQ reads only those tables, so its pages never
 * call Mailjet.
 *
 * Read-only towards Mailjet: it sends, schedules and changes nothing there.
 * Migration: 20261229090000_newsletter_stats.
 */
import { supabase } from '@platform/db';
import {
  getCampaignCounters,
  getCampaignDraft,
  getCampaignLinkClicks,
  getListMembers,
  getListName,
  listCampaigns,
  mailjetConfigFromEnv,
  type MailjetConfig,
} from '../lib/mailjet.js';
import { createLogger } from '../lib/logger.js';
import {
  READ_FOR_MS,
  dueForRead,
  findSentCampaign,
  issueStatsRow,
  sentAtOf,
  subscriberEvents,
} from '../workflows/newsletter/stats.js';

const log = createLogger('newsletter-stats');

const POLL_INTERVAL_MS = 15 * 60 * 1000;
const UPSERT_BATCH = 500;
/** Campaigns are looked up from a little before the send, in case the clocks differ. */
const LOOKUP_SLACK_MS = 6 * 60 * 60 * 1000;

let running = false;

export function startNewsletterStatsListener(): void {
  log.info('starting newsletter stats polling (15 min interval)');
  void tick();
  setInterval(() => void tick(), POLL_INTERVAL_MS);
}

async function tick(): Promise<void> {
  if (running) return;
  const cfg = mailjetConfigFromEnv();
  if (!cfg) return;
  running = true;
  try {
    await syncSubscribers(cfg).catch((err) => log.error({ err }, 'subscriber sync failed'));
    await refreshIssueStats(cfg, new Date()).catch((err) => log.error({ err }, 'issue stats refresh failed'));
  } finally {
    running = false;
  }
}

export async function syncSubscribers(cfg: MailjetConfig): Promise<number> {
  const [members, listName] = await Promise.all([getListMembers(cfg, cfg.listId), getListName(cfg, cfg.listId)]);
  const rows = subscriberEvents(cfg.listId, listName, members);
  for (let i = 0; i < rows.length; i += UPSERT_BATCH) {
    const { error } = await supabase
      .from('newsletter_subscriber_events')
      .upsert(rows.slice(i, i + UPSERT_BATCH), { onConflict: 'list_id,email,kind,occurred_at', ignoreDuplicates: true });
    if (error) throw new Error(`saving subscriber changes: ${error.message}`);
  }
  return rows.length;
}

export async function refreshIssueStats(cfg: MailjetConfig, now: Date): Promise<number> {
  const since = new Date(now.getTime() - READ_FOR_MS).toISOString();
  const { data: runs, error } = await supabase
    .from('newsletter_runs')
    .select('id, mailjet_draft_id, mailjet_sent_at, mailjet_scheduled_for')
    .not('mailjet_draft_id', 'is', null)
    .is('discarded_at', null)
    .or(`mailjet_sent_at.gte.${since},mailjet_scheduled_for.gte.${since}`);
  if (error) throw new Error(`reading sent issues: ${error.message}`);
  if (!runs?.length) return 0;

  const { data: existing } = await supabase
    .from('newsletter_issue_stats')
    .select('run_id, read_at')
    .in('run_id', runs.map((r) => r.id));
  const readAt = new Map((existing ?? []).map((row) => [row.run_id, row.read_at]));

  let read = 0;
  for (const run of runs) {
    const sentAt = sentAtOf(run, now);
    if (!sentAt || !dueForRead(sentAt, readAt.get(run.id) ?? null, now)) continue;
    try {
      await readIssue(cfg, run.id, Number(run.mailjet_draft_id), sentAt, now);
      read++;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      log.warn({ runId: run.id, err: message }, 'issue stats read failed');
      await supabase
        .from('newsletter_issue_stats')
        .upsert({ run_id: run.id, sent_at: sentAt, read_error: message.slice(0, 300), read_at: now.toISOString() }, { onConflict: 'run_id' });
    }
  }
  return read;
}

async function readIssue(cfg: MailjetConfig, runId: string, draftId: number, sentAt: string, now: Date): Promise<void> {
  const draft = await getCampaignDraft(cfg, draftId);
  const listId = draft.listId ?? cfg.listId;
  const campaigns = await listCampaigns(cfg, listId, new Date(Date.parse(sentAt) - LOOKUP_SLACK_MS));
  const campaignId = findSentCampaign(draft, campaigns, sentAt);
  if (!campaignId) throw new Error("Mailjet hasn't listed the sent campaign yet");
  const [counters, links, listName] = await Promise.all([
    getCampaignCounters(cfg, campaignId),
    getCampaignLinkClicks(cfg, campaignId),
    getListName(cfg, listId),
  ]);
  const row = issueStatsRow({ runId, campaignId, listId, listName, sentAt, counters, links, now });
  const { error } = await supabase.from('newsletter_issue_stats').upsert(row as never, { onConflict: 'run_id' });
  if (error) throw new Error(`saving issue stats: ${error.message}`);
}
