'use server';

import { revalidatePath } from 'next/cache';
import { getAuthedClient } from '@/lib/action';
import { humanizeError } from '@/lib/errors';
import { LIVE_STATUS, type ReviewableKind } from '@/lib/compliance/queue';

/**
 * Recording a Lex review, and publishing what was reviewed.
 *
 * These are one action rather than two on purpose. Both tables carry a CHECK
 * constraint — `active_requires_lex_review` and `published_requires_lex_review`
 * — that already makes review the precondition of publication, and template
 * bodies live in migrations, so a reviewer who finds a problem does not resolve
 * it here; they change the migration. That leaves publication as the only
 * outcome this surface produces, and splitting it into two buttons would invite
 * the state the constraints exist to prevent: reviewed, and quietly never
 * published.
 *
 * `lex_reviewed_by` is the signed-in user's id directly. `is_team_member()`
 * matches `team_members.id` against `auth.uid()`, so the two are the same
 * value, and there is no lookup to get wrong.
 */

const TABLE = {
  template: 'prepare_templates',
  library: 'client_library_entries',
  glossary: 'client_glossary_entries',
  law: 'client_law_entries',
  report: 'client_reports',
} as const satisfies Record<ReviewableKind, string>;

export interface RecordReviewInput {
  kind: ReviewableKind;
  id: string;
  /** What the reviewer looked at and concluded. Required — see below. */
  notes: string;
  /** ISO date. Required, and set per artefact rather than globally. */
  reviewDueDate: string;
}

export async function recordLexReview(input: RecordReviewInput) {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  const notes = input.notes.trim();
  if (!notes) {
    // A review with no note is a timestamp. The whole reason the column exists
    // is so that someone reading this row in eighteen months can tell what was
    // checked, and an empty string cannot answer that.
    return { error: 'Add a note saying what you reviewed before publishing.' };
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.reviewDueDate)) {
    return { error: 'Set the date this should next be reviewed.' };
  }

  // A law entry also needs its standing checked against the source, which the
  // CHECK constraint enforces. Said here, because the constraint's own failure
  // reads only as "a value isn't allowed".
  if (input.kind === 'law') {
    const { data: row, error: readError } = await auth.supabase
      .from(TABLE.law)
      .select('standing_checked_at')
      .eq('id', input.id)
      .maybeSingle();
    if (readError) return { error: humanizeError(readError) };
    if (row && !(row as { standing_checked_at: string | null }).standing_checked_at) {
      return {
        error: 'Check this entry’s standing against its source first, with Check standing, then publish it.',
      };
    }
  }

  // A template goes live by replacing whichever version of it is live now, so
  // it is published by a function that supersedes that version and activates
  // this one in one transaction. One active version per slug is a unique
  // index, so a plain update of version 1.1 failed while 1.0 was live, and HQ
  // had no other way to retire 1.0.
  if (input.kind === 'template') {
    const { error } = await auth.supabase.rpc('publish_template_version', {
      p_id: input.id,
      p_notes: notes,
      p_review_due: input.reviewDueDate,
    });
    if (error) return { error: describePublishError(error) };

    revalidatePath('/compliance');
    return { success: true };
  }

  const reviewedAt = new Date().toISOString();

  const shared = {
    lex_reviewed_at: reviewedAt,
    lex_reviewed_by: auth.user.id,
    lex_notes: notes,
    review_due_date: input.reviewDueDate,
  };

  // `last_reviewed_at` is on the library, glossary, law and reports tables, where the
  // constraint requires it alongside the Lex columns.
  const patch = { ...shared, status: LIVE_STATUS[input.kind], last_reviewed_at: reviewedAt };

  const { error } = await auth.supabase
    .from(TABLE[input.kind])
    .update(patch)
    .eq('id', input.id);

  if (error) {
    // client_law_entries_publish_gate raises this when there is no primary source.
    if (input.kind === 'law' && /needs a primary source/.test(error.message ?? '')) {
      return { error: 'Add a primary source to this entry before publishing it.' };
    }
    return { error: humanizeError(error) };
  }

  revalidatePath('/compliance');
  return { success: true };
}

/**
 * The template function's failures, in words. A unique violation can still
 * happen if two reviews of the same slug land at once; whichever was second
 * finds the other already live.
 */
function describePublishError(error: { code?: string; message?: string }): string {
  if (error.code === '23505') {
    return 'Another version of this went live at the same moment. Reload the page to see which.';
  }
  if (error.code === '23514' && /not waiting for review/.test(error.message ?? '')) {
    return 'This version is no longer waiting for review. Reload the page to see where it stands.';
  }
  return humanizeError(error);
}
