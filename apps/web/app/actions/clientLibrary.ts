'use server';

import { revalidatePath } from 'next/cache';
import { getAuthedClient } from '@/lib/action';
import { humanizeError } from '@/lib/errors';
import { frozenReason } from '@/lib/compliance/editing';

/**
 * The Minute library: sections and entries.
 *
 * `/library` is the reference layer a subscriber reads when a term in the Brief
 * or a heading in a `/prepare` template needs explaining. It had no sections,
 * no entries and no way to make either, so the route rendered nothing — and
 * rendered nothing quietly, which is how it went unnoticed.
 *
 * Publication is not here. An entry reaches a subscriber through the same Lex
 * queue on `/compliance` as a template, because `published_requires_lex_review`
 * makes review the precondition and one publish path is better than two.
 */

export async function createLibrarySection(input: {
  key: string;
  title: string;
  clientType: 'corporate' | 'smsf' | 'both';
  sortOrder?: number;
}) {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  const key = input.key.trim().toLowerCase();
  const title = input.title.trim();

  if (!/^[a-z0-9-]+$/.test(key)) {
    // The key is stable and referenced from elsewhere; a title can be reworded
    // freely and a key cannot, so it is worth being strict about here.
    return { error: 'The key can hold lowercase letters, numbers and hyphens only.' };
  }
  if (!title) return { error: 'Give the section a title.' };

  const { error } = await auth.supabase.from('client_library_sections').insert({
    key,
    title,
    client_type: input.clientType,
    sort_order: input.sortOrder ?? 0,
  });

  if (error) {
    if (error.code === '23505') return { error: `A section with the key ${key} already exists.` };
    return { error: humanizeError(error) };
  }

  revalidatePath('/compliance');
  return { success: true };
}

export async function createLibraryEntry(input: {
  sectionId: string;
  slug: string;
  title: string;
  body: string;
  regulatoryReferences?: string[];
}) {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  const slug = input.slug.trim().toLowerCase();
  const title = input.title.trim();
  const body = input.body.trim();

  if (!/^[a-z0-9-]+$/.test(slug)) {
    return { error: 'The slug can hold lowercase letters, numbers and hyphens only.' };
  }
  if (!title) return { error: 'Give the entry a title.' };
  if (!body) return { error: 'An entry with no body is not an entry.' };

  const { error } = await auth.supabase.from('client_library_entries').insert({
    section_id: input.sectionId,
    slug,
    title,
    body,
    regulatory_references: input.regulatoryReferences ?? [],
    // Draft, always. `published_requires_lex_review` would reject anything
    // else, and the right response to that constraint is to respect it.
    status: 'draft',
  });

  if (error) {
    if (error.code === '23505') return { error: `An entry with the slug ${slug} already exists.` };
    return { error: humanizeError(error) };
  }

  revalidatePath('/compliance');
  return { success: true };
}

/**
 * Edit an unpublished entry's body.
 *
 * No parser and no validation, unlike a `/prepare` template — an entry is
 * markdown prose and there is nothing to parse. That is a reason the editor
 * checks less, not a reason to withhold one, which is where an earlier pass got
 * this wrong and left the library uneditable.
 *
 * The immutability rule is the same and comes from the same trigger: a
 * published body cannot change, because a subscriber read it and a version of
 * the truth they were shown should still exist.
 */
export async function updateLibraryEntryBody(id: string, body: string) {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  if (body.trim() === '') return { error: 'An entry with no body is not an entry.' };

  const { data: row, error: readError } = await auth.supabase
    .from('client_library_entries')
    .select('id, status')
    .eq('id', id)
    .maybeSingle();

  if (readError) return { error: humanizeError(readError) };
  if (!row) return { error: 'That entry no longer exists.' };

  const frozen = frozenReason(row.status);
  if (frozen) return { error: frozen };

  const { error } = await auth.supabase
    .from('client_library_entries')
    .update({ body })
    .eq('id', id);

  if (error) return { error: humanizeError(error) };

  revalidatePath('/compliance');
  return { success: true };
}

/** The most sources one brief can carry, matching the table's CHECK. */
const MAX_BRIEF_SOURCES = 8;

/**
 * Ask Charlie to draft an entry.
 *
 * Inserts a `client_library_briefs` row as 'pending'; the agents server's
 * libraryBriefListener picks it up, drafts from the sources, runs the copy
 * check and Lex, and writes the draft to the review queue as 'lex_review'.
 * Nothing here publishes.
 *
 * The sources are the curation. Charlie drafts from what these pages say and
 * nothing else, so each one has to be a full https address it can read.
 */
export async function requestLibraryDraft(input: {
  sectionId: string;
  title: string;
  scope: string;
  sourceUrls: string[];
}) {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  const title = input.title.trim();
  const scope = input.scope.trim();
  const sourceUrls = [...new Set(input.sourceUrls.map((url) => url.trim()).filter(Boolean))];

  if (!title) return { error: 'Give the entry a working title.' };
  if (!scope) return { error: 'Say what the entry should cover.' };
  if (sourceUrls.length === 0) return { error: 'Add at least one source for Charlie to draft from.' };
  if (sourceUrls.length > MAX_BRIEF_SOURCES) {
    return { error: `A brief can carry ${MAX_BRIEF_SOURCES} sources at most.` };
  }
  const bad = sourceUrls.find((url) => !isHttpsUrl(url));
  if (bad) return { error: `${bad} is not a full https address.` };

  const { error } = await auth.supabase.from('client_library_briefs').insert({
    section_id: input.sectionId,
    title,
    scope,
    source_urls: sourceUrls,
    requested_by: auth.user.id,
    status: 'pending',
  });

  if (error) return { error: humanizeError(error) };

  revalidatePath('/compliance');
  return { success: true };
}

/** Send a failed brief back to Charlie, unchanged. */
export async function retryLibraryBrief(id: string) {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  // Only a failed brief: one that is drafting or drafted is not a retry.
  const { data, error } = await auth.supabase
    .from('client_library_briefs')
    .update({ status: 'pending', error: null, completed_at: null })
    .eq('id', id)
    .eq('status', 'failed')
    .select('id');

  if (error) return { error: humanizeError(error) };
  if (!data || data.length === 0) return { error: 'That brief is no longer waiting to be tried again.' };

  revalidatePath('/compliance');
  return { success: true };
}

function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.includes('.');
  } catch {
    return false;
  }
}
