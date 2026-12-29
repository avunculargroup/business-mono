import { describe, it, expect, vi } from 'vitest';

vi.mock('@platform/db', () => ({ supabase: {}, createRealtimeClient: () => ({}) }));
vi.mock('../workflows/briefHeadlines/start.js', () => ({ rerunBriefHeadlines: vi.fn() }));

const { handleRerunRequestRow } = await import('./briefHeadlinesRerunListener.js');

/** Records each update and answers the claim with `claimed`. */
function fakeDb(claimed: Array<{ id: string; edition_id: string }>) {
  const updates: Array<Record<string, unknown>> = [];
  const chain = (patch: Record<string, unknown>) => {
    updates.push(patch);
    const q = {
      eq: () => q,
      lt: () => q,
      select: async () => ({ data: claimed, error: null }),
      then: (resolve: (v: { error: null }) => void) => resolve({ error: null }),
    };
    return q;
  };
  return { db: { from: () => ({ update: chain }) }, updates };
}

describe('handleRerunRequestRow', () => {
  it('claims the request, reruns the edition and marks it done', async () => {
    const { db, updates } = fakeDb([{ id: 'r1', edition_id: 'e1' }]);
    const rerun = vi.fn().mockResolvedValue({ status: 'pending' });

    await handleRerunRequestRow({ id: 'r1', status: 'pending' }, { db, rerun });

    expect(rerun).toHaveBeenCalledWith('e1');
    expect(updates[0]).toEqual({ status: 'working' });
    expect(updates[1]).toMatchObject({ status: 'done', error: null });
  });

  it('writes the reason when the rerun fails, such as credit still out', async () => {
    const { db, updates } = fakeDb([{ id: 'r1', edition_id: 'e1' }]);
    const rerun = vi.fn().mockRejectedValue(new Error('The model is still out of credit'));

    await handleRerunRequestRow({ id: 'r1', status: 'pending' }, { db, rerun });

    expect(updates[1]).toMatchObject({ status: 'failed', error: 'The model is still out of credit' });
  });

  it('does nothing when another tick already claimed it', async () => {
    const { db, updates } = fakeDb([]);
    const rerun = vi.fn();

    await handleRerunRequestRow({ id: 'r1', status: 'pending' }, { db, rerun });

    expect(rerun).not.toHaveBeenCalled();
    expect(updates).toHaveLength(1);
  });

  it('skips a row that is not pending', async () => {
    const { db, updates } = fakeDb([{ id: 'r1', edition_id: 'e1' }]);
    const rerun = vi.fn();

    await handleRerunRequestRow({ id: 'r1', status: 'done' }, { db, rerun });

    expect(rerun).not.toHaveBeenCalled();
    expect(updates).toHaveLength(0);
  });
});
