'use server';

import { revalidatePath } from 'next/cache';
import { getAuthedClient } from '@/lib/action';
import { humanizeError } from '@/lib/errors';
import { normalizePaywalledDomain } from '@/lib/news/paywalledDomain';
import { IGNORE_REASONS, REDISTRIBUTION_OPTIONS } from '@/lib/news/publishers';

type Result<T = object> = ({ success: true } & T) | { error: string };

const DAILY = '/news/daily';
const SOURCES = '/news/sources';

/**
 * The vetting functions raise "host_claimed: <host> already belongs to <name>"
 * when a host is already some other publisher's. That sentence is the useful
 * part; a generic "already exists" would hide which publisher holds it.
 */
function vettingError(err: unknown, fallback: string): string {
  const message = (err as { message?: string } | null)?.message ?? '';
  const claimed = /^host_claimed:\s*(.+)$/.exec(message);
  if (claimed) return `${claimed[1]}. Map it to that publisher instead.`;
  return humanizeError(err, fallback);
}

// The vetting functions attribute the first batch of a site's items. The rest
// follow here, one batch a call, so no call runs into the database's request
// time limit. The decision is already saved by then, so a batch that fails is
// logged and left: the next approval or the site's new items catch it up.
const BACKFILL_BATCH = 25;
const BACKFILL_MAX_CALLS = 40;

type AuthedSupabase = Extract<Awaited<ReturnType<typeof getAuthedClient>>, { ok: true }>['supabase'];

async function finishBackfill(supabase: AuthedSupabase, host: string, firstBatch: number): Promise<number> {
  let total = firstBatch;
  let last = firstBatch;
  for (let i = 0; i < BACKFILL_MAX_CALLS && last >= BACKFILL_BATCH; i++) {
    const { data, error } = await supabase.rpc('backfill_host_publisher', { p_host: host, p_limit: BACKFILL_BATCH });
    if (error) {
      console.error('[briefHeadlines] backfill stopped', host, error);
      break;
    }
    last = Number(data ?? 0);
    total += last;
  }
  return total;
}

// Same rules as the paywalled list: lower case, no scheme, path or www.
function cleanHost(raw: string): string | null {
  const result = normalizePaywalledDomain(raw);
  return 'domain' in result ? result.domain : null;
}

// ── Editions ────────────────────────────────────────────────────────────────

/** Publish a pending edition: its neutral and reinstated titles go live in Minute. */
export async function publishBriefEdition(editionId: string): Promise<Result<{ status: string; headlines: number }>> {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  const { data, error } = await auth.supabase.rpc('publish_brief_headline_edition', { p_edition_id: editionId });
  if (error)
    return {
      error: humanizeError(error, "Couldn't publish today's headlines."),
    };
  const row = Array.isArray(data) ? data[0] : data;
  revalidatePath(DAILY);
  return {
    success: true,
    status: row?.status ?? 'published',
    headlines: Number(row?.headlines ?? 0),
  };
}

/**
 * Run Lex again on an edition that ran while the model was out of credit. The
 * agents server picks the request up and redoes the edition from the editor's
 * picks; it replaces anything reinstated on it so far.
 */
export async function requestBriefLexRerun(editionId: string): Promise<Result> {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };
  const { supabase, user } = auth;

  const { data: edition } = await supabase
    .from('brief_headline_editions')
    .select('status')
    .eq('id', editionId)
    .maybeSingle();
  if (!edition) return { error: "That edition couldn't be found." };
  if (edition.status !== 'pending') return { error: "This edition is already published, so Lex can't run on it again." };

  const { error } = await supabase
    .from('brief_headline_rerun_requests')
    .insert({ edition_id: editionId, requested_by: user.id });
  if (error) {
    // The open-request index: a press while Lex is already running.
    if (error.code === '23505') return { error: 'Lex is already checking this edition.' };
    return { error: humanizeError(error, "Couldn't ask Lex to run again.") };
  }
  revalidatePath(DAILY);
  return { success: true };
}

/** Put a withheld title back. On a live edition it reaches subscribers straight away. */
export async function reinstateBriefHeadline(reviewId: string): Promise<Result> {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  const { error } = await auth.supabase.rpc('reinstate_brief_headline', {
    p_review_id: reviewId,
  });
  if (error) return { error: humanizeError(error, "Couldn't reinstate that headline.") };
  revalidatePath(DAILY);
  return { success: true };
}

/**
 * Keep one story from a site nobody has vetted, or from a platform such as
 * LinkedIn, without approving the site. On a live edition it goes in now.
 */
export async function keepBriefStory(reviewId: string): Promise<Result> {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  const { error } = await auth.supabase.rpc('keep_brief_story', { p_review_id: reviewId });
  if (error) return { error: humanizeError(error, "Couldn't keep that story.") };
  revalidatePath(DAILY);
  return { success: true };
}

/** Take one headline off a live edition. The row stays, so the record does too. */
export async function withdrawBriefHeadline(headlineId: string): Promise<Result> {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  const { error } = await auth.supabase
    .from('brief_headlines')
    .update({ withdrawn_at: new Date().toISOString() })
    .eq('id', headlineId)
    .is('withdrawn_at', null);
  if (error) return { error: humanizeError(error, "Couldn't withdraw that headline.") };
  revalidatePath(DAILY);
  return { success: true };
}

/**
 * Take the quote of the day out. Before publishing it never goes out; after,
 * subscribers stop seeing it straight away. Either way the edition stays.
 */
export async function dropBriefQuote(editionId: string): Promise<Result> {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  const { error } = await auth.supabase.rpc('drop_brief_quote', { p_edition_id: editionId });
  if (error) return { error: humanizeError(error, "Couldn't take the quote out.") };
  revalidatePath(DAILY);
  return { success: true };
}

/** Pull a whole edition. Minute then shows the previous day's, if still fresh. */
export async function withdrawBriefEdition(editionId: string): Promise<Result> {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  const { error } = await auth.supabase
    .from('brief_headline_editions')
    .update({ status: 'withdrawn' })
    .eq('id', editionId);
  if (error)
    return {
      error: humanizeError(error, "Couldn't withdraw today's headlines."),
    };
  revalidatePath(DAILY);
  return { success: true };
}

// ── Publishers ──────────────────────────────────────────────────────────────

/** Approve a new publisher at this host. Its items from the last 90 days are attributed. */
export async function approvePublisherHost(
  rawHost: string,
  rawName: string,
  redistribution: string = 'internal_only',
): Promise<Result<{ attributed: number }>> {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  const host = cleanHost(rawHost);
  const name = rawName.trim();
  if (!host) return { error: 'Enter a site, like coindesk.com.' };
  if (!name) return { error: 'Give the publisher a name, as readers know it.' };
  if (!(REDISTRIBUTION_OPTIONS as readonly string[]).includes(redistribution)) {
    return { error: 'Pick how the publisher allows its headlines to be used.' };
  }

  const { data, error } = await auth.supabase.rpc('approve_publisher_host', {
    p_host: host,
    p_name: name,
    p_redistribution: redistribution,
  });
  if (error) return { error: vettingError(error, `Couldn't approve ${host}.`) };
  const row = Array.isArray(data) ? data[0] : data;
  const attributed = await finishBackfill(auth.supabase, host, Number(row?.attributed ?? 0));
  revalidatePath(SOURCES);
  return { success: true, attributed };
}

/** This host is another address of a publisher already on the list. */
export async function mapHostToPublisher(
  rawHost: string,
  publisherId: string,
): Promise<Result<{ attributed: number }>> {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  const host = cleanHost(rawHost);
  if (!host) return { error: 'Enter a site, like coindesk.com.' };
  if (!publisherId) return { error: 'Pick the publisher this site belongs to.' };

  const { data, error } = await auth.supabase.rpc('map_host_to_publisher', {
    p_host: host,
    p_publisher_id: publisherId,
  });
  if (error)
    return {
      error: vettingError(error, `Couldn't add ${host} to that publisher.`),
    };
  const row = Array.isArray(data) ? data[0] : data;
  const attributed = await finishBackfill(auth.supabase, host, Number(row?.attributed ?? 0));
  revalidatePath(SOURCES);
  return { success: true, attributed };
}

/** Keep this host out of the Brief for good, with the reason on record. */
export async function ignorePublisherHost(rawHost: string, rawName: string, rawReason: string): Promise<Result> {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  const host = cleanHost(rawHost);
  const reason = rawReason.trim();
  if (!host) return { error: 'Enter a site, like coindesk.com.' };
  if (!(IGNORE_REASONS as readonly string[]).includes(reason)) {
    return { error: 'Pick why this site stays out of the Brief.' };
  }

  const { data, error } = await auth.supabase.rpc('ignore_publisher_host', {
    p_host: host,
    p_name: rawName.trim() || host,
    p_reason: reason,
  });
  if (error) return { error: vettingError(error, `Couldn't ignore ${host}.`) };
  const row = Array.isArray(data) ? data[0] : data;
  await finishBackfill(auth.supabase, host, Number(row?.attributed ?? 0));
  revalidatePath(SOURCES);
  return { success: true };
}
