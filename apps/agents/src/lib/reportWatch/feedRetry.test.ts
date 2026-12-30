import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFakeSupabase, type FakeSupabaseClient } from '../../../test/mocks/supabase.js';

let fakeSupabase: FakeSupabaseClient;
vi.mock('@platform/db', () => ({
  get supabase() {
    return fakeSupabase;
  },
}));

const toNewsItemMock = vi.fn();
vi.mock('./toNewsItem.js', () => ({
  reportToNewsItem: (...args: unknown[]) => toNewsItemMock(...args),
}));

const { retryFeedHandoff } = await import('./feedRetry.js');

const report = (over: Record<string, unknown> = {}) => ({
  id: 'r1',
  source_id: 's1',
  title: 'The case for a 10% bitcoin allocation',
  body: 'Body text.',
  source_url: 'https://river.com/content/the-case-for-a-10-bitcoin-allocation',
  canonical_url: null,
  published_at: null,
  file_format: 'html',
  page_count: null,
  word_count: 3291,
  extraction_quality: 'good',
  ...over,
});

beforeEach(() => {
  fakeSupabase = createFakeSupabase();
  toNewsItemMock.mockReset();
  toNewsItemMock.mockResolvedValue({ newsItemId: 'n1', relevanceScore: 0.7, status: 'inserted' });
});

describe('retryFeedHandoff', () => {
  it('hands a report that never reached the feed to it again', async () => {
    fakeSupabase.__setResponse('reports', { data: [report()], error: null });
    fakeSupabase.__setResponse('news_sources', { data: [{ id: 's1', name: 'River Financial — Research', tier: 'tier_2' }], error: null });
    fakeSupabase.__setResponse('news_items', { data: [], error: null });

    const created = await retryFeedHandoff('rt1');

    expect(created).toBe(1);
    expect(toNewsItemMock).toHaveBeenCalledOnce();
    expect(toNewsItemMock.mock.calls[0][0]).toMatchObject({
      reportId: 'r1',
      sourceName: 'River Financial — Research',
      url: 'https://river.com/content/the-case-for-a-10-bitcoin-allocation',
      wordCount: 3291,
    });
  });

  it('links to a feed item with the same URL instead of ingesting again', async () => {
    fakeSupabase.__setResponse('reports', { data: [report()], error: null });
    fakeSupabase.__setResponse('news_sources', { data: [{ id: 's1', name: 'River', tier: null }], error: null });
    fakeSupabase.__setResponse('news_items', { data: [{ id: 'existing' }], error: null });

    const created = await retryFeedHandoff('rt1');

    expect(created).toBe(0);
    expect(toNewsItemMock).not.toHaveBeenCalled();
    const updates = fakeSupabase.__buildersFor('reports').filter((b) => b.update.mock.calls.length);
    expect(updates[0]!.update.mock.calls[0][0]).toEqual({ news_item_id: 'existing' });
  });

  it('does nothing when every recent report is in the feed', async () => {
    fakeSupabase.__setResponse('reports', { data: [], error: null });
    expect(await retryFeedHandoff('rt1')).toBe(0);
    expect(toNewsItemMock).not.toHaveBeenCalled();
  });
});
