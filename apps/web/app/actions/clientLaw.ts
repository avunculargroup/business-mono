'use server';

import { revalidatePath } from 'next/cache';
import { getAuthedClient } from '@/lib/action';
import { humanizeError } from '@/lib/errors';
import { frozenReason } from '@/lib/compliance/editing';

/**
 * Minute's law and rulings: legislation, ATO rulings and court decisions.
 *
 * Entries are added by hand here, and publish through the Lex queue on
 * `/compliance`, as glossary and library entries do. Two things the database
 * checks on its own: every source must sit on an official host listed in
 * `client_law_source_hosts`, and an entry cannot publish without a primary
 * source and a standing check.
 *
 * The standing is the one thing that changes after publishing. A judgment can
 * be appealed, a ruling withdrawn, an Act amended, and a subscriber reading
 * the entry needs the current answer. So a standing check is allowed on a
 * published entry, where a body edit is not: it records what the source shows
 * today, when it was checked, and adds a line to the history when the standing
 * moved. It does not reopen the Lex review, because it changes the label and
 * one short note, not the summary that was reviewed.
 */

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const KINDS = ['legislation', 'ruling', 'case'] as const;
const CLIENT_TYPES = ['both', 'corporate', 'smsf'] as const;
const STANDINGS: Record<(typeof KINDS)[number], readonly string[]> = {
  legislation: ['in_force', 'not_yet_in_force', 'repealed'],
  ruling: ['current', 'under_appeal', 'overturned', 'withdrawn', 'superseded'],
  case: ['current', 'under_appeal', 'overturned', 'withdrawn', 'superseded'],
};

/** How often a standing should be looked at again. */
const CHECK_EVERY_DAYS = 90;

type Kind = (typeof KINDS)[number];

function list(text: string): string[] {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function dueFrom(now: Date): string {
  const due = new Date(now.getTime() + CHECK_EVERY_DAYS * 24 * 60 * 60 * 1000);
  return due.toISOString().slice(0, 10);
}

export async function createLawEntry(input: {
  slug: string;
  kind: Kind;
  title: string;
  citation: string;
  authority: string;
  datedOn: string;
  summary: string;
  body: string;
  stillOpen: string;
  standing: string;
  standingNote: string;
  compilation: string;
  inForceFrom: string;
  clientType: (typeof CLIENT_TYPES)[number];
  aliases: string;
  relatedSlugs: string;
}) {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  const slug = input.slug.trim().toLowerCase();
  const title = input.title.trim();
  const citation = input.citation.trim();
  const authority = input.authority.trim();
  const summary = input.summary.trim();
  const datedOn = input.datedOn.trim();
  const inForceFrom = input.inForceFrom.trim();

  if (!SLUG.test(slug)) {
    return { error: 'The slug can hold lowercase letters and numbers, joined by single hyphens.' };
  }
  if (!KINDS.includes(input.kind)) return { error: 'Pick legislation, a ruling or a case.' };
  if (!title) return { error: 'Give the entry its title, as the source writes it.' };
  if (!citation) return { error: 'Add the citation, like [2026] HCA 21 or TR 2024/1.' };
  if (!authority) return { error: 'Name who made it: the court, the ATO or the Parliament.' };
  if (datedOn && !DAY.test(datedOn)) return { error: 'Write the date as YYYY-MM-DD.' };
  if (inForceFrom && !DAY.test(inForceFrom)) return { error: 'Write the in-force date as YYYY-MM-DD.' };
  if (!summary) return { error: 'Add the one-sentence summary that shows under the title.' };
  if (!STANDINGS[input.kind].includes(input.standing)) {
    return { error: 'Pick a standing that fits the kind.' };
  }
  if (!CLIENT_TYPES.includes(input.clientType)) return { error: 'Pick who sees the entry.' };

  // The author reads the standing off the source as they write the entry, so
  // that counts as its first check.
  const now = new Date();
  const { error } = await auth.supabase.from('client_law_entries').insert({
    slug,
    kind: input.kind,
    title,
    citation,
    authority,
    dated_on: datedOn || null,
    summary,
    body: input.body.trim(),
    still_open: input.stillOpen.trim() || null,
    standing: input.standing,
    standing_note: input.standingNote.trim() || null,
    standing_checked_at: now.toISOString(),
    standing_check_due: dueFrom(now),
    compilation: input.kind === 'legislation' ? input.compilation.trim() || null : null,
    in_force_from: input.kind === 'legislation' ? inForceFrom || null : null,
    client_type: input.clientType,
    aliases: list(input.aliases),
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

/** Edit an unpublished entry's body. A published body is frozen, as a glossary entry's is. */
export async function updateLawEntryBody(id: string, body: string) {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  const { data: row, error: readError } = await auth.supabase
    .from('client_law_entries')
    .select('id, status')
    .eq('id', id)
    .maybeSingle();

  if (readError) return { error: humanizeError(readError) };
  if (!row) return { error: 'That entry no longer exists.' };

  const frozen = frozenReason(row.status);
  if (frozen) return { error: frozen };

  const { error } = await auth.supabase.from('client_law_entries').update({ body }).eq('id', id);

  if (error) return { error: humanizeError(error) };

  revalidatePath('/compliance');
  return { success: true };
}

export async function addLawSource(input: {
  entryId: string;
  title: string;
  url: string;
  sourceName: string;
  isPrimary: boolean;
}) {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  const title = input.title.trim();
  const url = input.url.trim();
  const sourceName = input.sourceName.trim();

  if (!title) return { error: 'Give the source its title, as the page writes it.' };
  if (!/^https:\/\//i.test(url)) return { error: 'The link has to start with https://.' };
  if (!sourceName) return { error: 'Name who publishes it, like the High Court or the ATO.' };

  const { error } = await auth.supabase.from('client_law_sources').insert({
    entry_id: input.entryId,
    title,
    url,
    source_name: sourceName,
    is_primary: input.isPrimary,
  });

  if (error) {
    if (error.code === '23505') return { error: 'That link is already on this entry.' };
    // The gate names the host, which is what the founder needs to see.
    if (/official source/i.test(error.message)) {
      return {
        error:
          'That site is not on the list of official sources. Link the court, the ATO, AustLII or the legislation register instead.',
      };
    }
    return { error: humanizeError(error) };
  }

  revalidatePath('/compliance');
  return { success: true };
}

export async function removeLawSource(id: string) {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  // The database checks for a primary source only as an entry publishes, so
  // the last one on a published entry is kept here.
  const { data: source, error: readError } = await auth.supabase
    .from('client_law_sources')
    .select('id, entry_id, is_primary, client_law_entries(status)')
    .eq('id', id)
    .maybeSingle();

  if (readError) return { error: humanizeError(readError) };
  if (!source) return { error: 'That source is already gone.' };

  const found = source as unknown as {
    entry_id: string;
    is_primary: boolean;
    client_law_entries: { status: string } | { status: string }[] | null;
  };
  const entry = found.client_law_entries;
  const status = Array.isArray(entry) ? entry[0]?.status : entry?.status;
  if (found.is_primary && status === 'published') {
    const { count, error: countError } = await auth.supabase
      .from('client_law_sources')
      .select('id', { count: 'exact', head: true })
      .eq('entry_id', found.entry_id)
      .eq('is_primary', true);
    if (countError) return { error: humanizeError(countError) };
    if ((count ?? 0) <= 1) {
      return { error: 'A published entry needs its primary source. Add another primary source first.' };
    }
  }

  const { error } = await auth.supabase.from('client_law_sources').delete().eq('id', id);

  if (error) return { error: humanizeError(error) };

  revalidatePath('/compliance');
  return { success: true };
}

/**
 * Record what the source shows today. When the standing moved, a line goes on
 * the history, dated today, so the entry shows how it got here.
 */
export async function recordStandingCheck(input: {
  id: string;
  standing: string;
  standingNote: string;
  historyNote: string;
}) {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  const { data: row, error: readError } = await auth.supabase
    .from('client_law_entries')
    .select('id, kind, standing, history, status')
    .eq('id', input.id)
    .maybeSingle();

  if (readError) return { error: humanizeError(readError) };
  if (!row) return { error: 'That entry no longer exists.' };
  if (row.status === 'archived') return { error: 'This entry is archived, so its standing is no longer checked.' };

  const kind = row.kind as Kind;
  if (!STANDINGS[kind]?.includes(input.standing)) {
    return { error: 'Pick a standing that fits the kind.' };
  }

  const moved = input.standing !== row.standing;
  const historyNote = input.historyNote.trim();
  if (moved && !historyNote) {
    return { error: 'Say in a line what changed, like “Special leave to appeal granted”.' };
  }

  const now = new Date();
  const history = Array.isArray(row.history) ? row.history : [];
  const patch: Record<string, unknown> = {
    standing: input.standing,
    standing_note: input.standingNote.trim() || null,
    standing_checked_at: now.toISOString(),
    standing_check_due: dueFrom(now),
  };
  if (moved) {
    patch.history = [...history, { on: now.toISOString().slice(0, 10), note: historyNote }];
  }

  const { error } = await auth.supabase.from('client_law_entries').update(patch).eq('id', input.id);

  if (error) return { error: humanizeError(error) };

  revalidatePath('/compliance');
  return { success: true };
}
