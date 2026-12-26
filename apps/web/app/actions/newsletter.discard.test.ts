import { describe, it, expect, vi, beforeEach } from 'vitest';

const { revalidatePath } = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath }));

let row: Record<string, unknown> | null;
let update: { values: Record<string, unknown>; filters: Array<[string, unknown]> } | null;

const supabase = {
  from: () => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: null }) }) }),
    update: (values: Record<string, unknown>) => {
      update = { values, filters: [] };
      const chain = {
        eq: (col: string, val: unknown) => {
          update!.filters.push([col, val]);
          return Object.assign(Promise.resolve({ error: null }), chain);
        },
      };
      return chain;
    },
  }),
};

vi.mock('@/lib/action', () => ({
  getAuthedClient: vi.fn(async () => ({ ok: true, supabase, user: { id: 'director-1' } })),
}));

import { discardNewsletterRun } from './newsletter';

beforeEach(() => {
  update = null;
  revalidatePath.mockClear();
});

describe('discardNewsletterRun', () => {
  it('cancels an issue waiting at a review step, so it cannot be resumed', async () => {
    row = { status: 'suspended_gate2', mailjet_draft_id: null, mailjet_scheduled_for: null, mailjet_sent_at: null, discarded_at: null };
    expect(await discardNewsletterRun('run-1')).toEqual({ success: true });
    expect(update!.values).toMatchObject({ status: 'cancelled', pending_decision: null, discarded_by: 'director-1' });
    expect(update!.filters).toContainEqual(['status', 'suspended_gate2']);
  });

  it('only hides an unsent Mailjet draft and keeps its status', async () => {
    row = { status: 'completed', mailjet_draft_id: '42', mailjet_scheduled_for: null, mailjet_sent_at: null, discarded_at: null };
    expect(await discardNewsletterRun('run-1')).toEqual({ success: true });
    expect(update!.values).not.toHaveProperty('status');
    expect(update!.values).toHaveProperty('discarded_at');
  });

  it('refuses a scheduled issue', async () => {
    row = { status: 'completed', mailjet_draft_id: '42', mailjet_scheduled_for: '2026-12-28T20:00:00Z', mailjet_sent_at: null, discarded_at: null };
    expect(await discardNewsletterRun('run-1')).toEqual({ error: expect.stringContaining('Cancel the schedule') });
    expect(update).toBeNull();
  });

  it('refuses a run that is still working', async () => {
    row = { status: 'running', discarded_at: null };
    expect(await discardNewsletterRun('run-1')).toEqual({ error: expect.stringContaining('still working') });
    expect(update).toBeNull();
  });
});
