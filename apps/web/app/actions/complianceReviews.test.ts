import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFakeSupabase, type FakeSupabaseClient } from '@/test/mocks/supabase';

const { revalidatePath } = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath }));

let supabase: FakeSupabaseClient;
let authed: boolean;

vi.mock('@/lib/action', () => ({
  getAuthedClient: vi.fn(async () =>
    authed
      ? { ok: true, supabase, user: { id: 'director-1' } }
      : { ok: false, error: 'You need to be signed in to do that.' },
  ),
}));

import { recordLexReview } from './complianceReviews';

function input(overrides: Partial<Parameters<typeof recordLexReview>[0]> = {}) {
  return {
    kind: 'template' as const,
    id: 't1',
    notes: 'Read in full. No changes needed.',
    reviewDueDate: '2027-09-12',
    ...overrides,
  };
}

/** The patch object the action handed to `.update()`. */
function patchFor(table: string): Record<string, unknown> {
  const builder = supabase.__buildersFor(table)[0];
  return builder!.update.mock.calls[0]![0] as Record<string, unknown>;
}

beforeEach(() => {
  supabase = createFakeSupabase();
  supabase.__setResponse('prepare_templates', { data: null, error: null });
  supabase.__setResponse('client_library_entries', { data: null, error: null });
  supabase.__setResponse('client_glossary_entries', { data: null, error: null });
  authed = true;
  revalidatePath.mockClear();
});

describe('recordLexReview', () => {
  it('publishes a template through the function that retires the live version', async () => {
    const result = await recordLexReview(input());

    expect(result).toEqual({ success: true });
    expect(supabase.rpc).toHaveBeenCalledWith('publish_template_version', {
      p_id: 't1',
      p_notes: 'Read in full. No changes needed.',
      p_review_due: '2027-09-12',
    });
    // Not a direct update, which the one-active-per-slug index refuses while
    // an earlier version is live.
    expect(supabase.__buildersFor('prepare_templates')).toHaveLength(0);
  });

  it('publishes a library entry as published, not active', async () => {
    // The two tables spell the live state differently, and the CHECK constraint
    // on each rejects the other's word.
    await recordLexReview(input({ kind: 'library', id: 'l1' }));

    expect(patchFor('client_library_entries').status).toBe('published');
  });

  it('sets last_reviewed_at on a library entry, because its constraint requires it', async () => {
    await recordLexReview(input({ kind: 'library', id: 'l1' }));

    expect(patchFor('client_library_entries').last_reviewed_at).toEqual(
      expect.any(String),
    );
  });

  it('publishes a glossary entry with the columns its constraint requires', async () => {
    await recordLexReview(input({ kind: 'glossary', id: 'g1' }));

    const patch = patchFor('client_glossary_entries');
    expect(patch.status).toBe('published');
    expect(patch.last_reviewed_at).toEqual(expect.any(String));
    expect(patch.lex_reviewed_by).toBe('director-1');
  });

  it('updates the row it was given and no other', async () => {
    await recordLexReview(input({ kind: 'library', id: 'the-one' }));

    const builder = supabase.__buildersFor('client_library_entries')[0];
    expect(builder!.eq).toHaveBeenCalledWith('id', 'the-one');
  });

  it('does not revalidate when publishing a template failed', async () => {
    supabase.rpc.mockResolvedValueOnce({ data: null, error: { message: 'permission denied' } });

    const result = await recordLexReview(input());

    expect(result.error).toBeTruthy();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('refuses a review with no note', async () => {
    // The note is the whole audit value of the row. A timestamp and a name do
    // not tell anyone in eighteen months what was checked.
    const result = await recordLexReview(input({ notes: '   ' }));

    expect(result).toEqual({
      error: 'Add a note saying what you reviewed before publishing.',
    });
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  it('refuses a malformed review date', async () => {
    const result = await recordLexReview(input({ reviewDueDate: 'next year' }));

    expect(result).toEqual({ error: 'Set the date this should next be reviewed.' });
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  it('refuses when nobody is signed in', async () => {
    authed = false;

    const result = await recordLexReview(input());

    expect(result).toEqual({ error: 'You need to be signed in to do that.' });
  });

  it('explains a race with another review of the same template', async () => {
    // Two reviews of one slug landing at once: the second meets the
    // one-active-per-slug index, and the raw message names the index.
    supabase.rpc.mockResolvedValueOnce({ data: null, error: { message: 'duplicate key value', code: '23505' } });

    const result = await recordLexReview(input());

    expect(result.error).toMatch(/went live at the same moment/);
  });

  it('says so when the version was already published', async () => {
    supabase.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'Template t1 is active, not waiting for review', code: '23514' },
    });

    const result = await recordLexReview(input());

    expect(result.error).toMatch(/no longer waiting for review/);
  });

  it('revalidates the queue so the row leaves it', async () => {
    await recordLexReview(input());

    expect(revalidatePath).toHaveBeenCalledWith('/compliance');
  });

  it('does not revalidate when the write failed', async () => {
    supabase.__setResponse('client_library_entries', {
      data: null,
      error: { message: 'permission denied' },
    });

    const result = await recordLexReview(input({ kind: 'library', id: 'l1' }));

    expect(result.error).toBeTruthy();
    expect(revalidatePath).not.toHaveBeenCalled();
  });
  it('stops a law entry whose standing has not been checked, and says what to do', async () => {
    supabase.__setResponses('client_law_entries', [{ data: { standing_checked_at: null }, error: null }]);

    const result = await recordLexReview(input({ kind: 'law', id: 'w1' }));

    expect(result.error).toMatch(/Check standing/);
    // Only the read: nothing was written.
    expect(supabase.__buildersFor('client_law_entries')).toHaveLength(1);
  });

  it('publishes a law entry once its standing has been checked', async () => {
    supabase.__setResponses('client_law_entries', [
      { data: { standing_checked_at: '2026-12-31T00:00:00Z' }, error: null },
      { data: null, error: null },
    ]);

    const result = await recordLexReview(input({ kind: 'law', id: 'w1' }));

    expect(result).toEqual({ success: true });
    const update = supabase.__buildersFor('client_law_entries')[1]!.update.mock.calls[0]![0] as Record<string, unknown>;
    expect(update.status).toBe('published');
    expect(update.last_reviewed_at).toEqual(expect.any(String));
  });

  it('names a missing primary source instead of a generic error', async () => {
    supabase.__setResponses('client_law_entries', [
      { data: { standing_checked_at: '2026-12-31T00:00:00Z' }, error: null },
      { data: null, error: { message: 'client_law_entries: x needs a primary source before it is published' } },
    ]);

    const result = await recordLexReview(input({ kind: 'law', id: 'w1' }));

    expect(result.error).toBe('Add a primary source to this entry before publishing it.');
  });
});
