import { describe, it, expect, vi, beforeEach } from 'vitest';

const { revalidatePath } = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath }));

// A newsletter_runs row and a record of the updates written to it.
let row: Record<string, unknown> | null;
let updates: Array<{ values: Record<string, unknown>; filters: string[] }>;

const supabase = {
  from: () => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: null }) }) }),
    update: (values: Record<string, unknown>) => {
      const entry = { values, filters: [] as string[] };
      updates.push(entry);
      const chain = {
        eq: (col: string) => {
          entry.filters.push(`eq ${col}`);
          return chain;
        },
        is: (col: string, v: unknown) => {
          entry.filters.push(`is ${col} ${String(v)}`);
          return chain;
        },
        then: (resolve: (r: { error: null }) => void) => resolve({ error: null }),
      };
      return chain;
    },
  }),
};

vi.mock('@/lib/action', () => ({
  getAuthedClient: vi.fn(async () => ({ ok: true, supabase, user: { id: 'director-1', email: 'chris@example.com' } })),
}));

import { requestMailjetDraft } from './newsletterMailjet';

beforeEach(() => {
  row = { status: 'completed', mailjet_handoff: true, mailjet_draft_id: null, mailjet_draft_requested_at: null };
  updates = [];
  vi.stubGlobal('fetch', vi.fn());
});

describe('requestMailjetDraft', () => {
  it('asks the agents for the draft and never calls Mailjet itself', async () => {
    await expect(requestMailjetDraft('run-1')).resolves.toEqual({ success: true });
    expect(updates).toHaveLength(1);
    expect(updates[0]!.values).toEqual({ mailjet_draft_requested_at: expect.any(String), mailjet_handoff_error: null });
    expect(updates[0]!.filters).toContain('is mailjet_draft_id null');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('makes no second request when the issue is already in Mailjet', async () => {
    row = { ...row, mailjet_draft_id: '42' };
    await expect(requestMailjetDraft('run-1')).resolves.toEqual({ success: true });
    expect(updates).toHaveLength(0);
  });

  it('does not ask twice within a couple of minutes', async () => {
    row = { ...row, mailjet_draft_requested_at: new Date().toISOString() };
    await expect(requestMailjetDraft('run-1')).resolves.toEqual({ success: true });
    expect(updates).toHaveLength(0);
  });

  it('refuses an issue that is not finished or not set up for Mailjet', async () => {
    row = { ...row, status: 'suspended_gate2' };
    await expect(requestMailjetDraft('run-1')).resolves.toEqual({ error: expect.stringMatching(/isn't finished/) });
    row = { status: 'completed', mailjet_handoff: false, mailjet_draft_id: null };
    await expect(requestMailjetDraft('run-1')).resolves.toEqual({ error: expect.stringMatching(/isn't set up/) });
    expect(updates).toHaveLength(0);
  });
});
