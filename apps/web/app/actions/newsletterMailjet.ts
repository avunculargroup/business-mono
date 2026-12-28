'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getAuthedClient } from '@/lib/action';
import { humanizeError } from '@/lib/errors';
import {
  cancelSchedule,
  getCampaign,
  mailjetKeysFromEnv,
  parseTestAddresses,
  scheduleCampaign,
  sendCampaign,
  sendTest,
  zonedLocalToDate,
  type CampaignSummary,
  type MailjetKeys,
} from '@/lib/newsletter/mailjetCampaign';
import { syncUnsubTokens } from '@/lib/newsletter/mailjetContacts';
import { stampBlockHeight } from '@/lib/newsletter/blockHeight';

// The Treasury Block's last step, after the issue is in Mailjet as a draft:
// send a test, schedule it or send it, each from a director's own press in
// HQ's newsletter review. Every action reads the campaign live from Mailjet
// first and acts only on the draft id the agents service stored on the run.
// Schedule and Send also take the recipient count the director confirmed, and
// stop if the list has changed size since, so nobody sends to a list they
// didn't see.

type Result<T extends object = object> = ({ success: true } & T) | { error: string };

const NOT_SET_UP = "HQ isn't connected to Mailjet yet. The keys go on the web app's settings in Vercel.";
// Schedules must leave Mailjet a little room, and nobody means "in 30 seconds".
const MIN_LEAD_MS = 5 * 60 * 1000;

async function loadRun(workflowRunId: string) {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error } as const;
  const keys = mailjetKeysFromEnv();
  if (!keys) return { error: NOT_SET_UP } as const;
  const { supabase, user } = auth;
  const { data: run, error } = await supabase
    .from('newsletter_runs')
    .select('workflow_run_id, status, mailjet_draft_id, mailjet_sent_at')
    .eq('workflow_run_id', workflowRunId)
    .maybeSingle();
  if (error) return { error: humanizeError(error) } as const;
  if (!run) return { error: 'That newsletter run no longer exists.' } as const;
  const draftId = (run.mailjet_draft_id as string | null) ?? null;
  if (!draftId) return { error: "This issue isn't in Mailjet yet." } as const;
  return { supabase, user, keys, draftId, run } as const;
}

/** Give every reader on the list a working unsubscribe link before the email goes anywhere. */
async function prepareUnsubscribeLinks(keys: MailjetKeys, listId: number): Promise<{ error: string } | null> {
  try {
    await syncUnsubTokens(keys, listId);
    return null;
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Mailjet said no.';
    return { error: `HQ couldn't prepare the readers' unsubscribe links, so nothing was sent. ${reason}` };
  }
}

async function readCampaign(keys: MailjetKeys, draftId: string): Promise<CampaignSummary | { error: string }> {
  try {
    return await getCampaign(keys, draftId);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Couldn't reach Mailjet." };
  }
}

/** Where the campaign stands in Mailjet now. Read-only. */
export async function loadMailjetCampaign(
  workflowRunId: string,
): Promise<Result<{ campaign: CampaignSummary; signedInEmail: string | null }>> {
  const ctx = await loadRun(workflowRunId);
  if ('error' in ctx) return { error: ctx.error as string };
  const campaign = await readCampaign(ctx.keys, ctx.draftId);
  if ('error' in campaign) return campaign;
  // A schedule set here went out on its own: note it, so the pane can retire the issue.
  if (campaign.state === 'sent' && !ctx.run.mailjet_sent_at) {
    await ctx.supabase
      .from('newsletter_runs')
      .update({ mailjet_sent_at: campaign.scheduledFor ?? new Date().toISOString(), mailjet_scheduled_for: null })
      .eq('workflow_run_id', workflowRunId);
  }
  return { success: true, campaign, signedInEmail: ctx.user.email ?? null };
}

const testSchema = z.object({ addresses: z.string().max(1000) });

/** Send the draft as a test to the typed addresses only. */
export async function sendMailjetTest(workflowRunId: string, addresses: string): Promise<Result<{ emails: string[] }>> {
  const parsedInput = testSchema.safeParse({ addresses });
  if (!parsedInput.success) return { error: 'Add the addresses for the test.' };
  const parsed = parseTestAddresses(parsedInput.data.addresses);
  if ('error' in parsed) return { error: parsed.error };

  const ctx = await loadRun(workflowRunId);
  if ('error' in ctx) return { error: ctx.error as string };
  const campaign = await readCampaign(ctx.keys, ctx.draftId);
  if ('error' in campaign) return campaign;
  const notReady = await prepareUnsubscribeLinks(ctx.keys, campaign.listId);
  if (notReady) return notReady;
  try {
    await sendTest(ctx.keys, ctx.draftId, parsed.emails);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Mailjet didn't take the test." };
  }
  await ctx.supabase
    .from('newsletter_runs')
    .update({ mailjet_test_sent_at: new Date().toISOString(), mailjet_test_recipients: parsed.emails })
    .eq('workflow_run_id', workflowRunId);
  revalidatePath('/content');
  return { success: true, emails: parsed.emails };
}

const confirmSchema = z.object({ expectedRecipients: z.number().int().min(0) });

/** Check the campaign is still an unsent draft to the list size the director confirmed. */
async function checkBeforeSending(keys: MailjetKeys, draftId: string, expectedRecipients: number, at: Date | null) {
  const campaign = await readCampaign(keys, draftId);
  if ('error' in campaign) return campaign;
  if (campaign.state === 'sent') return { error: 'This issue has already been sent.' };
  if (campaign.state === 'scheduled') return { error: 'This issue is already scheduled. Cancel the schedule first.' };
  if (campaign.state !== 'draft') return { error: "The Mailjet campaign isn't a draft any more, so HQ won't send it." };
  if (campaign.recipients !== expectedRecipients) {
    return {
      error: `The list now has ${campaign.recipients} subscribers, not the ${expectedRecipients} you confirmed. Check it and try again.`,
    };
  }
  if (campaign.recipients === 0) return { error: 'The list has no subscribers, so there is nobody to send to.' };
  const notReady = await prepareUnsubscribeLinks(keys, campaign.listId);
  if (notReady) return notReady;
  // The masthead's block height, as of when it goes out. Best-effort.
  await stampBlockHeight(keys, draftId, at);
  return campaign;
}

/** Schedule the campaign to its list at a Melbourne wall-clock time ("2026-12-29T07:00"). */
export async function scheduleMailjetCampaign(
  workflowRunId: string,
  localTime: string,
  expectedRecipients: number,
): Promise<Result<{ at: string }>> {
  if (!confirmSchema.safeParse({ expectedRecipients }).success) return { error: 'Confirm who it goes to first.' };
  const at = zonedLocalToDate(localTime);
  if (!at) return { error: 'Pick a date and time.' };
  if (at.getTime() - Date.now() < MIN_LEAD_MS) return { error: 'Pick a time at least five minutes from now.' };

  const ctx = await loadRun(workflowRunId);
  if ('error' in ctx) return { error: ctx.error as string };
  const checked = await checkBeforeSending(ctx.keys, ctx.draftId, expectedRecipients, at);
  if ('error' in checked) return checked;
  try {
    await scheduleCampaign(ctx.keys, ctx.draftId, at.toISOString());
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Mailjet didn't take the schedule." };
  }
  await ctx.supabase
    .from('newsletter_runs')
    .update({
      mailjet_scheduled_for: at.toISOString(),
      mailjet_sent_by: ctx.user.id,
      mailjet_recipient_count: checked.recipients,
    })
    .eq('workflow_run_id', workflowRunId);
  revalidatePath('/content');
  return { success: true, at: at.toISOString() };
}

/** Take the campaign off its schedule. It goes back to being a draft. */
export async function cancelMailjetSchedule(workflowRunId: string): Promise<Result> {
  const ctx = await loadRun(workflowRunId);
  if ('error' in ctx) return { error: ctx.error as string };
  const campaign = await readCampaign(ctx.keys, ctx.draftId);
  if ('error' in campaign) return campaign;
  if (campaign.state !== 'scheduled') return { error: "This issue isn't scheduled." };
  try {
    await cancelSchedule(ctx.keys, ctx.draftId);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Mailjet didn't cancel the schedule." };
  }
  await ctx.supabase.from('newsletter_runs').update({ mailjet_scheduled_for: null }).eq('workflow_run_id', workflowRunId);
  revalidatePath('/content');
  return { success: true };
}

/** Send the campaign to its whole list now. Can't be called back. */
export async function sendMailjetCampaign(workflowRunId: string, expectedRecipients: number): Promise<Result> {
  if (!confirmSchema.safeParse({ expectedRecipients }).success) return { error: 'Confirm who it goes to first.' };
  const ctx = await loadRun(workflowRunId);
  if ('error' in ctx) return { error: ctx.error as string };
  const checked = await checkBeforeSending(ctx.keys, ctx.draftId, expectedRecipients, null);
  if ('error' in checked) return checked;
  try {
    await sendCampaign(ctx.keys, ctx.draftId);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Mailjet didn't send it." };
  }
  const { error } = await ctx.supabase
    .from('newsletter_runs')
    .update({
      mailjet_sent_at: new Date().toISOString(),
      mailjet_sent_by: ctx.user.id,
      mailjet_recipient_count: checked.recipients,
      mailjet_scheduled_for: null,
    })
    .eq('workflow_run_id', workflowRunId);
  revalidatePath('/content');
  // The send went through even if the note of it didn't save.
  if (error) return { error: `It was sent, but HQ couldn't record that: ${humanizeError(error)}` };
  return { success: true };
}

// A run whose hand-off made no Mailjet draft (the agents service was missing
// its Mailjet settings, or Mailjet refused it) can ask for it again. HQ only
// writes the request: the agents' newsletter gate listener claims it and runs
// the same hand-off, which only ever makes a draft.
const REQUEST_WAIT_MS = 2 * 60 * 1000;

/** Ask the agents to make this issue's Mailjet draft. Makes a draft only, never sends. */
export async function requestMailjetDraft(workflowRunId: string): Promise<Result> {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };
  const { supabase } = auth;
  const { data: run, error: findError } = await supabase
    .from('newsletter_runs')
    .select('status, mailjet_handoff, mailjet_draft_id, mailjet_draft_requested_at')
    .eq('workflow_run_id', workflowRunId)
    .maybeSingle();
  if (findError) return { error: humanizeError(findError) };
  if (!run) return { error: 'That newsletter run no longer exists.' };
  if (run.status !== 'completed') return { error: "This issue isn't finished yet." };
  if (!run.mailjet_handoff) return { error: "This newsletter isn't set up to go to Mailjet." };
  if (run.mailjet_draft_id) return { success: true };
  const asked = run.mailjet_draft_requested_at ? Date.parse(run.mailjet_draft_requested_at as string) : 0;
  if (asked && Date.now() - asked < REQUEST_WAIT_MS) return { success: true };

  const { error } = await supabase
    .from('newsletter_runs')
    .update({ mailjet_draft_requested_at: new Date().toISOString(), mailjet_handoff_error: null })
    .eq('workflow_run_id', workflowRunId)
    .is('mailjet_draft_id', null);
  if (error) return { error: humanizeError(error) };
  revalidatePath('/content');
  return { success: true };
}

/**
 * Ask the agents to re-render this issue into the draft it already has in
 * Mailjet, so a change to the email's design reaches it. Only while Mailjet
 * still shows the campaign as a draft. Replaces the content only; sends nothing.
 */
export async function requestMailjetDraftUpdate(workflowRunId: string): Promise<Result> {
  const ctx = await loadRun(workflowRunId);
  if ('error' in ctx) return { error: ctx.error as string };
  const campaign = await readCampaign(ctx.keys, ctx.draftId);
  if ('error' in campaign) return campaign;
  if (campaign.state !== 'draft') {
    return { error: 'Only a draft can be updated. Cancel the schedule first if it is scheduled.' };
  }
  const { error } = await ctx.supabase
    .from('newsletter_runs')
    .update({ mailjet_draft_requested_at: new Date().toISOString(), mailjet_handoff_error: null })
    .eq('workflow_run_id', workflowRunId);
  if (error) return { error: humanizeError(error) };
  revalidatePath('/content');
  return { success: true };
}
