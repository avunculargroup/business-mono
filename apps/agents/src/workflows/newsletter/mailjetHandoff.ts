/**
 * After a newsletter issue is saved, hand it to Mailjet as a draft campaign
 * and tell the director it's there.
 *
 * Only for runs started with mailjetHandoff (The Treasury Block's routine sets
 * mailjet_handoff), whose settings are kept on the newsletter_runs row so a
 * resumed run still knows them. The hand-off makes a *draft*: nothing goes to
 * subscribers until a person sends it from Mailjet.
 *
 * Best-effort, like the gate emails: it never throws, so a Mailjet outage or a
 * missing key leaves the saved issue untouched and the run completed. Runs at
 * most once per run (mailjet_draft_id on the row). When it makes no draft it
 * says why in mailjet_handoff_error, so HQ can offer "Make Mailjet draft"; the
 * gate listener runs it again when HQ asks (mailjet_draft_requested_at).
 */

import { supabase } from '@platform/db';
import { createLogger } from '../../lib/logger.js';
import {
  createCampaignDraft,
  updateCampaignDraftContent,
  syncUnsubTokens,
  NEWSLETTER_SENDER_NAME,
  mailjetConfigFromEnv,
  missingMailjetSettings,
  type MailjetConfig,
} from '../../lib/mailjet.js';
import { loadCompanyFooter } from '../../lib/sendNewsDigest.js';
import type { CompanyFooter } from '../../lib/emailLayout.js';
import { MAILJET_APP_URL, sendGateEmail } from './gateEmail.js';
import { renderSubscriberEmail, usableFeatureImage, type FromBts } from './subscriberEmail.js';
import { mempoolAdapter } from '../../lib/onchain/adapters/mempool.js';

const log = createLogger('newsletter-mailjet');

// newsletter_runs isn't fully in the generated Database types. Cast at the boundary.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = { from: (table: string) => any };

interface RunRow {
  publication_name?: string | null;
  tagline?: string | null;
  mailjet_handoff?: boolean | null;
  from_bts?: FromBts | null;
  mailjet_draft_id?: string | null;
  /** The feature image picked in HQ, if any. */
  feature_image?: unknown;
}

export interface HandoffDeps {
  db: AnyClient;
  config: () => MailjetConfig | null;
  missing: () => string[];
  createDraft: typeof createCampaignDraft;
  updateDraft: typeof updateCampaignDraftContent;
  syncTokens: typeof syncUnsubTokens;
  company: () => Promise<CompanyFooter>;
  notify: typeof sendGateEmail;
  /** The Bitcoin block height now, for the masthead; null when it can't be read. */
  blockHeight: () => Promise<number | null>;
}

/** The chain tip from mempool.space. Best-effort: a miss leaves the date alone. */
async function currentBlockHeight(): Promise<number | null> {
  try {
    const res = await mempoolAdapter.fetchLatest([
      { key: 'block_height', provider: 'mempool', providerMetricCode: null, unit: '' },
    ]);
    if (!res.ok) return null;
    const obs = res.observations.find((o) => o.key === 'block_height');
    return obs && Number.isFinite(obs.value) ? obs.value : null;
  } catch {
    return null;
  }
}

const defaultDeps: HandoffDeps = {
  db: supabase as unknown as AnyClient,
  config: () => mailjetConfigFromEnv(),
  missing: () => missingMailjetSettings(),
  createDraft: createCampaignDraft,
  updateDraft: updateCampaignDraftContent,
  syncTokens: syncUnsubTokens,
  company: loadCompanyFooter,
  notify: sendGateEmail,
  blockHeight: currentBlockHeight,
};

/** The active information-only notice, verbatim, or null if none is active. */
async function activeNotice(db: AnyClient): Promise<string | null> {
  try {
    const { data } = await db
      .from('compliance_documents')
      .select('body')
      .eq('doc_type', 'information_notice')
      .eq('status', 'active')
      .maybeSingle();
    const body = (data?.body as string | undefined)?.trim();
    return body || null;
  } catch {
    return null;
  }
}

/** Save why the hand-off made no draft, or clear it. Best-effort. */
async function recordError(db: AnyClient, runId: string, error: string | null): Promise<void> {
  try {
    await db.from('newsletter_runs').update({ mailjet_handoff_error: error }).eq('workflow_run_id', runId);
  } catch (err) {
    log.warn({ err, runId }, 'could not record the Mailjet hand-off error (continuing)');
  }
}

/** Record the hand-off in agent_activity. Best-effort. */
async function logActivity(
  db: AnyClient,
  args: { runId: string; contentItemId: string; status: 'auto' | 'error'; detail: Record<string, unknown> },
): Promise<void> {
  try {
    await db.from('agent_activity').insert({
      agent_name: 'charlie',
      action: 'newsletter_mailjet_draft',
      status: args.status,
      trigger_type: 'agent',
      workflow_run_id: args.runId,
      entity_type: 'content_item',
      entity_id: args.contentItemId,
      proposed_actions: [{ type: 'mailjet_campaign_draft', ...args.detail }],
    });
  } catch (err) {
    log.warn({ err, runId: args.runId }, 'agent_activity insert failed (continuing)');
  }
}

/** The subscriber email for a saved issue, as it goes to Mailjet. */
async function renderIssue(
  db: AnyClient,
  deps: HandoffDeps,
  run: RunRow,
  contentItemId: string,
  publication: string,
) {
  const { data: item, error } = await db
    .from('content_items')
    .select('title, body')
    .eq('id', contentItemId)
    .maybeSingle();
  if (error || !item?.body) throw new Error(`content_item ${contentItemId} not found`);

  const [company, notice, blockHeight] = await Promise.all([deps.company(), activeNotice(db), deps.blockHeight()]);
  return renderSubscriberEmail({
    title: (item.title as string) ?? publication,
    markdown: item.body as string,
    publicationName: publication,
    tagline: run.tagline,
    company,
    notice,
    fromBts: run.from_bts,
    blockHeight,
    featureImage: usableFeatureImage(run.feature_image),
  });
}

/**
 * Re-render a saved issue and replace its Mailjet draft's content, so a change
 * to the email's design reaches a draft that was already made. Only while the
 * campaign is still a draft in Mailjet; sends nothing. HQ asks for it from step
 * 4 (mailjet_draft_requested_at on a run that has a draft). Never throws.
 */
export async function refreshMailjetDraft(
  args: { runId: string; contentItemId: string },
  deps: HandoffDeps = defaultDeps,
): Promise<'skipped' | 'not_set_up' | 'updated' | 'failed'> {
  const { runId, contentItemId } = args;
  const { db } = deps;
  try {
    const { data: run } = (await db
      .from('newsletter_runs')
      .select('*')
      .eq('workflow_run_id', runId)
      .maybeSingle()) as { data: RunRow | null };
    if (!run?.mailjet_handoff || !run.mailjet_draft_id) return 'skipped';
    const config = deps.config();
    if (!config) {
      await recordError(db, runId, `The agents service is missing these Mailjet settings: ${deps.missing().join(', ')}.`);
      return 'not_set_up';
    }
    const publication = run.publication_name?.trim() || 'The newsletter';
    const email = await renderIssue(db, deps, run, contentItemId, publication);
    // Each reader's unsubscribe link reads their token from Mailjet.
    await deps.syncTokens(config);
    await deps.updateDraft(config, run.mailjet_draft_id, {
      html: email.html,
      text: email.text,
      senderName: NEWSLETTER_SENDER_NAME,
      // A renamed publication (The Treasury Block, 28 Dec 2026) retitles the draft too.
      subject: email.subject,
      title: email.subject,
    });
    await db
      .from('newsletter_runs')
      .update({ mailjet_handed_off_at: new Date().toISOString(), mailjet_handoff_error: null })
      .eq('workflow_run_id', runId);
    await logActivity(db, {
      runId,
      contentItemId,
      status: 'auto',
      detail: { draft_id: run.mailjet_draft_id, refreshed: true },
    });
    return 'updated';
  } catch (err) {
    log.warn({ err, runId }, 'Mailjet draft refresh failed (continuing)');
    const reason = err instanceof Error ? err.message : String(err);
    await recordError(db, runId, `The draft wasn't updated: ${reason.slice(0, 300)}`);
    return 'failed';
  }
}

export async function handOffToMailjet(
  args: { runId: string; contentItemId: string; signalNumber: string | null },
  deps: HandoffDeps = defaultDeps,
): Promise<'skipped' | 'not_set_up' | 'created' | 'failed'> {
  const { runId, contentItemId, signalNumber } = args;
  const { db } = deps;
  try {
    const { data: run } = (await db
      .from('newsletter_runs')
      .select('*')
      .eq('workflow_run_id', runId)
      .maybeSingle()) as { data: RunRow | null };
    if (!run?.mailjet_handoff) return 'skipped';
    if (run.mailjet_draft_id) return 'skipped';

    const publication = run.publication_name?.trim() || 'The newsletter';
    const config = deps.config();
    if (!config) {
      const missing = deps.missing();
      await recordError(db, runId, `The agents service is missing these Mailjet settings: ${missing.join(', ')}.`);
      await deps.notify({
        runId,
        signalNumber,
        kind: 'mailjet_not_set_up',
        message: `${publication} is saved in HQ, but I couldn't make the draft campaign in Mailjet yet.\n\nHQ needs these settings on the agents service in Railway: ${missing.join(', ')}. Once they're in, press Make Mailjet draft on this issue in HQ's newsletter review, and later issues go to Mailjet by themselves.`,
      });
      return 'not_set_up';
    }

    const email = await renderIssue(db, deps, run, contentItemId, publication);
    // Each reader's unsubscribe link reads their token from Mailjet.
    await deps.syncTokens(config);

    const { id } = await deps.createDraft(config, {
      title: email.subject,
      subject: email.subject,
      senderName: NEWSLETTER_SENDER_NAME,
      html: email.html,
      text: email.text,
    });

    await db
      .from('newsletter_runs')
      .update({
        mailjet_draft_id: String(id),
        mailjet_handed_off_at: new Date().toISOString(),
        mailjet_handoff_error: null,
      })
      .eq('workflow_run_id', runId);
    await logActivity(db, { runId, contentItemId, status: 'auto', detail: { draft_id: id, list_id: config.listId } });

    await deps.notify({
      runId,
      signalNumber,
      kind: 'mailjet_ready',
      message: `${email.subject} is ready in Mailjet\n\nIt's a draft campaign to your subscriber list, and nothing has gone to readers. In HQ's newsletter review, send yourself a test, then send it or schedule it for Tuesday morning. You can do the same in Mailjet.`,
      buttonHref: MAILJET_APP_URL,
    });
    return 'created';
  } catch (err) {
    log.warn({ err, runId }, 'Mailjet hand-off failed (continuing)');
    const reason = err instanceof Error ? err.message : String(err);
    await recordError(db, runId, `Mailjet didn't take the draft: ${reason.slice(0, 300)}`);
    await logActivity(db, { runId, contentItemId, status: 'error', detail: { error: reason.slice(0, 300) } });
    await deps.notify({
      runId,
      signalNumber,
      kind: 'mailjet_failed',
      message: `The issue is saved in HQ, but Mailjet didn't take the draft campaign.\n\nThe error was: ${reason.slice(0, 300)}\n\nYou can try again with Make Mailjet draft in HQ's newsletter review.`,
    });
    return 'failed';
  }
}
