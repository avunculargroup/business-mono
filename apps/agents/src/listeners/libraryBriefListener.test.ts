import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFakeSupabase, type FakeSupabaseClient } from '../../test/mocks/supabase.js';

const fakeSupabase: FakeSupabaseClient = createFakeSupabase();
const draftSpy = vi.fn(async () => undefined);

vi.mock('@platform/db', () => ({ createRealtimeClient: () => fakeSupabase }));
vi.mock('../workflows/libraryDraft/index.js', () => ({ draftLibraryBrief: draftSpy }));

const { handleLibraryBriefRow, reconcilePendingBriefs } = await import('./libraryBriefListener.js');

describe('handleLibraryBriefRow', () => {
  beforeEach(() => {
    draftSpy.mockClear();
    fakeSupabase.from.mockClear();
    fakeSupabase.__responses.clear();
    fakeSupabase.__builders.length = 0;
  });

  it('claims a pending brief and drafts it', async () => {
    fakeSupabase.__setResponse('client_library_briefs', { data: [{ id: 'q1' }], error: null });

    await handleLibraryBriefRow({ id: 'q1', status: 'pending' });

    const builder = fakeSupabase.__buildersFor('client_library_briefs')[0];
    expect(builder?.update).toHaveBeenCalledWith({ status: 'drafting', error: null });
    expect(builder?.eq).toHaveBeenCalledWith('status', 'pending');
    expect(draftSpy).toHaveBeenCalledWith('q1');
  });

  it('does not draft when the claim affects no row (already taken)', async () => {
    fakeSupabase.__setResponse('client_library_briefs', { data: [], error: null });

    await handleLibraryBriefRow({ id: 'q1', status: 'pending' });

    expect(draftSpy).not.toHaveBeenCalled();
  });

  it('ignores a row that is not pending without touching the db', async () => {
    await handleLibraryBriefRow({ id: 'q1', status: 'drafting' });

    expect(fakeSupabase.from).not.toHaveBeenCalled();
    expect(draftSpy).not.toHaveBeenCalled();
  });
});

describe('reconcilePendingBriefs', () => {
  beforeEach(() => {
    draftSpy.mockClear();
    fakeSupabase.from.mockClear();
    fakeSupabase.__responses.clear();
    fakeSupabase.__builders.length = 0;
  });

  it('sweeps and drafts briefs Realtime missed', async () => {
    fakeSupabase.__setResponse('client_library_briefs', { data: [{ id: 'q9', status: 'pending' }], error: null });

    await reconcilePendingBriefs();

    const builder = fakeSupabase.__buildersFor('client_library_briefs')[0];
    expect(builder?.select).toHaveBeenCalledWith('id, status');
    expect(draftSpy).toHaveBeenCalledWith('q9');
  });
});
