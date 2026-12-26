'use server';

import { revalidatePath } from 'next/cache';
import { getAuthedClient } from '@/lib/action';
import { humanizeError } from '@/lib/errors';
import { frozenReason } from '@/lib/compliance/editing';

/**
 * The Minute glossary: entries and their explainer links.
 *
 * An entry publishes through the Lex queue on `/compliance`, exactly as a
 * library entry does, because `client_glossary_published_requires_lex_review`
 * makes review the precondition. Links are a separate decision with a
 * separate gate: each one needs a founder's approval here before a subscriber
 * sees it, and an article also needs its host to belong to an approved
 * publisher, which `client_glossary_links_gate` checks in the database.
 */

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const CATEGORIES = ['indicators', 'bitcoin', 'macro', 'treasury'] as const;
const KINDS = ['article', 'video', 'paper'] as const;

function list(text: string): string[] {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export async function createGlossaryEntry(input: {
  slug: string;
  term: string;
  category: (typeof CATEGORIES)[number];
  summary: string;
  body: string;
  aliases: string;
  metricKeys: string;
  relatedSlugs: string;
}) {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  const slug = input.slug.trim().toLowerCase();
  const term = input.term.trim();
  const summary = input.summary.trim();

  if (!SLUG.test(slug)) {
    return { error: 'The slug can hold lowercase letters and numbers, joined by single hyphens.' };
  }
  if (!term) return { error: 'Give the entry its term.' };
  if (!summary) return { error: 'Add the one-sentence summary that shows under the term.' };
  if (!CATEGORIES.includes(input.category)) return { error: 'Pick a category.' };

  const { error } = await auth.supabase.from('client_glossary_entries').insert({
    slug,
    term,
    category: input.category,
    summary,
    body: input.body.trim(),
    aliases: list(input.aliases),
    metric_keys: list(input.metricKeys),
    related_slugs: list(input.relatedSlugs).map((one) => one.toLowerCase()),
    // Draft, always: the constraint publishes nothing without a Lex review.
    status: 'draft',
    created_by: auth.user.id,
  });

  if (error) {
    if (error.code === '23505') return { error: `An entry with the slug ${slug} already exists.` };
    return { error: humanizeError(error) };
  }

  revalidatePath('/compliance');
  return { success: true };
}

/** Edit an unpublished entry's body. A published body is frozen, as a library entry's is. */
export async function updateGlossaryEntryBody(id: string, body: string) {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  const { data: row, error: readError } = await auth.supabase
    .from('client_glossary_entries')
    .select('id, status')
    .eq('id', id)
    .maybeSingle();

  if (readError) return { error: humanizeError(readError) };
  if (!row) return { error: 'That entry no longer exists.' };

  const frozen = frozenReason(row.status);
  if (frozen) return { error: frozen };

  const { error } = await auth.supabase
    .from('client_glossary_entries')
    .update({ body })
    .eq('id', id);

  if (error) return { error: humanizeError(error) };

  revalidatePath('/compliance');
  return { success: true };
}

export async function addGlossaryLink(input: {
  entryId: string;
  kind: (typeof KINDS)[number];
  title: string;
  url: string;
  sourceName: string;
  lengthNote: string;
}) {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  const title = input.title.trim();
  const url = input.url.trim();
  const sourceName = input.sourceName.trim();

  if (!KINDS.includes(input.kind)) return { error: 'Pick article, video or paper.' };
  if (!title) return { error: 'Give the link its title, as its publisher wrote it.' };
  if (!/^https:\/\//i.test(url)) return { error: 'The link has to start with https://.' };
  if (!sourceName) return { error: 'Name the publisher, or the channel for a video.' };

  const { error } = await auth.supabase.from('client_glossary_links').insert({
    entry_id: input.entryId,
    kind: input.kind,
    title,
    url,
    source_name: sourceName,
    length_note: input.lengthNote.trim() || null,
    status: 'proposed',
  });

  if (error) {
    if (error.code === '23505') return { error: 'That link is already on this entry.' };
    return { error: humanizeError(error) };
  }

  revalidatePath('/compliance');
  return { success: true };
}

/**
 * Approve a link: the approver says they opened it and found it as described,
 * so the check date is the approval date.
 */
export async function approveGlossaryLink(id: string) {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  const now = new Date().toISOString();
  const { error } = await auth.supabase
    .from('client_glossary_links')
    .update({ status: 'approved', approved_by: auth.user.id, approved_at: now, checked_at: now })
    .eq('id', id);

  if (error) {
    // The gate's own message names the host, which is the useful part.
    if (/approved publisher/.test(error.message)) {
      return {
        error:
          'This article is not on an approved publisher’s site. Approve the publisher first, or add it as a video or paper if that is what it is.',
      };
    }
    return { error: humanizeError(error) };
  }

  revalidatePath('/compliance');
  return { success: true };
}

/** Take a link down. The row stays, so it can be approved again later. */
export async function withdrawGlossaryLink(id: string) {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  const { error } = await auth.supabase
    .from('client_glossary_links')
    .update({ status: 'withdrawn' })
    .eq('id', id);

  if (error) return { error: humanizeError(error) };

  revalidatePath('/compliance');
  return { success: true };
}
