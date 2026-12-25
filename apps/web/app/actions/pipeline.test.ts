import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFakeSupabase, type FakeSupabaseClient } from '@/test/mocks/supabase';

const { revalidatePath } = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath }));

let supabase: FakeSupabaseClient;
vi.mock('@/lib/action', () => ({
  getAuthedClient: vi.fn(async () => ({ ok: true, supabase, user: { id: 'director-1' } })),
}));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => supabase) }));

import { movePipelineItem } from './pipeline';

function statusUpdates() {
  return supabase
    .__buildersFor('content_items')
    .flatMap((b) => b.update.mock.calls.map((c) => c[0] as Record<string, unknown>));
}

beforeEach(() => {
  supabase = createFakeSupabase();
  revalidatePath.mockClear();
});

describe('movePipelineItem', () => {
  it('moves a shared idea to draft', async () => {
    supabase.__setResponse('content_items', { data: { status: 'idea', social_accounts: null }, error: null });

    expect(await movePipelineItem('ci-1', 'draft')).toEqual({ success: true });
    expect(statusUpdates()).toEqual([{ status: 'draft' }]);
  });

  it.each(['scheduled', 'published', 'review', 'approved'])('never moves an item to %s', async (status) => {
    expect(await movePipelineItem('ci-1', status)).toEqual({
      error: 'Schedule or mark the post as posted from Content.',
    });
    expect(statusUpdates()).toEqual([]);
  });

  it('leaves a scheduled post where it is', async () => {
    supabase.__setResponse('content_items', { data: { status: 'scheduled', social_accounts: null }, error: null });

    expect(await movePipelineItem('ci-1', 'draft')).toEqual({
      error: 'This post is scheduled or posted. Change it from Content.',
    });
    expect(statusUpdates()).toEqual([]);
  });

  it("refuses the other founder's post", async () => {
    supabase.__setResponse('content_items', {
      data: { status: 'draft', social_accounts: { team_member_id: 'tm-sam', owner: { full_name: 'Sam Lee' } } },
      error: null,
    });

    expect(await movePipelineItem('ci-1', 'idea')).toEqual({ error: 'Only Sam can change this post.' });
    expect(statusUpdates()).toEqual([]);
  });
});
