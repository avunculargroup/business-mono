import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFakeSupabase, type FakeSupabaseClient } from '@/test/mocks/supabase';

const { revalidatePath } = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath }));

let supabase: FakeSupabaseClient;
let authed: boolean;

vi.mock('@/lib/action', () => ({
  getAuthedClient: vi.fn(async () =>
    authed
      ? { ok: true, supabase, user: { id: 'founder-1' } }
      : { ok: false, error: 'You need to be signed in to do that.' },
  ),
}));

import {
  approvePublisherHost,
  ignorePublisherHost,
  keepBriefStory,
  mapHostToPublisher,
  publishBriefEdition,
  reinstateBriefHeadline,
  requestBriefLexRerun,
  withdrawBriefEdition,
  withdrawBriefHeadline,
} from './briefHeadlines';

beforeEach(() => {
  supabase = createFakeSupabase();
  supabase.__setResponse('brief_headlines', { data: null, error: null });
  supabase.__setResponse('brief_headline_editions', { data: null, error: null });
  authed = true;
  revalidatePath.mockClear();
});

describe('run Lex again', () => {
  it('queues a request for a pending edition, from the founder who asked', async () => {
    supabase.__setResponse('brief_headline_editions', { data: { status: 'pending' }, error: null });
    supabase.__setResponse('brief_headline_rerun_requests', { data: null, error: null });

    const result = await requestBriefLexRerun('ed-1');

    const builder = supabase.__buildersFor('brief_headline_rerun_requests')[0]!;
    expect(builder.insert).toHaveBeenCalledWith({ edition_id: 'ed-1', requested_by: 'founder-1' });
    expect(result).toEqual({ success: true });
  });

  it('refuses a published edition', async () => {
    supabase.__setResponse('brief_headline_editions', { data: { status: 'published' }, error: null });

    const result = await requestBriefLexRerun('ed-1');

    expect(result).toEqual({ error: "This edition is already published, so Lex can't run on it again." });
    expect(supabase.__buildersFor('brief_headline_rerun_requests')).toHaveLength(0);
  });

  it('says so when Lex is already running on it', async () => {
    supabase.__setResponse('brief_headline_editions', { data: { status: 'pending' }, error: null });
    supabase.__setResponse('brief_headline_rerun_requests', { data: null, error: { code: '23505', message: 'duplicate' } as { message: string } });

    expect(await requestBriefLexRerun('ed-1')).toEqual({ error: 'Lex is already checking this edition.' });
  });
});

describe('editions', () => {
  it('publishes through the database function and reports the count', async () => {
    supabase.rpc.mockResolvedValue({ data: [{ status: 'published', headlines: 4 }], error: null });

    const result = await publishBriefEdition('ed-1');

    expect(supabase.rpc).toHaveBeenCalledWith('publish_brief_headline_edition', { p_edition_id: 'ed-1' });
    expect(result).toEqual({ success: true, status: 'published', headlines: 4 });
    expect(revalidatePath).toHaveBeenCalledWith('/news/daily');
  });

  it('reinstates a withheld title through the database function', async () => {
    const result = await reinstateBriefHeadline('rev-1');

    expect(supabase.rpc).toHaveBeenCalledWith('reinstate_brief_headline', { p_review_id: 'rev-1' });
    expect(result).toEqual({ success: true });
  });

  it('keeps one story on its own through the database function', async () => {
    const result = await keepBriefStory('rev-2');

    expect(supabase.rpc).toHaveBeenCalledWith('keep_brief_story', { p_review_id: 'rev-2' });
    expect(result).toEqual({ success: true });
  });

  it('withdraws a headline by stamping it, and keeps the row', async () => {
    await withdrawBriefHeadline('h-1');

    const builder = supabase.__buildersFor('brief_headlines')[0]!;
    expect(builder.update).toHaveBeenCalledWith({ withdrawn_at: expect.any(String) });
    expect(builder.delete).not.toHaveBeenCalled();
  });

  it('withdraws an edition by status, never by deleting it', async () => {
    await withdrawBriefEdition('ed-1');

    const builder = supabase.__buildersFor('brief_headline_editions')[0]!;
    expect(builder.update).toHaveBeenCalledWith({ status: 'withdrawn' });
    expect(builder.delete).not.toHaveBeenCalled();
  });

  it('refuses when nobody is signed in', async () => {
    authed = false;
    expect(await publishBriefEdition('ed-1')).toEqual({ error: 'You need to be signed in to do that.' });
    expect(supabase.rpc).not.toHaveBeenCalled();
  });
});

describe('publishers', () => {
  it('approves the cleaned host with its name and use of headlines', async () => {
    supabase.rpc.mockResolvedValue({ data: [{ publisher_id: 'p1', attributed: 7 }], error: null });

    const result = await approvePublisherHost('https://www.CoinDesk.com/markets', ' CoinDesk ', 'quotable');

    expect(supabase.rpc).toHaveBeenCalledWith('approve_publisher_host', {
      p_host: 'coindesk.com',
      p_name: 'CoinDesk',
      p_redistribution: 'quotable',
    });
    expect(result).toEqual({ success: true, attributed: 7 });
    expect(revalidatePath).toHaveBeenCalledWith('/news/sources');
  });

  it('says which publisher already holds a host', async () => {
    supabase.rpc.mockResolvedValue({
      data: null,
      error: { code: '23505', message: 'host_claimed: rba.gov.au already belongs to Reserve Bank of Australia' },
    });

    const result = await approvePublisherHost('rba.gov.au', 'RBA');

    expect(result).toEqual({
      error: 'rba.gov.au already belongs to Reserve Bank of Australia. Map it to that publisher instead.',
    });
  });

  it('catches up the rest of a busy site in batches after the first', async () => {
    supabase.rpc
      .mockResolvedValueOnce({ data: [{ publisher_id: 'p1', attributed: 25 }], error: null })
      .mockResolvedValueOnce({ data: 25, error: null })
      .mockResolvedValueOnce({ data: 6, error: null });

    const result = await approvePublisherHost('finance.yahoo.com', 'Yahoo Finance');

    expect(supabase.rpc).toHaveBeenCalledTimes(3);
    expect(supabase.rpc).toHaveBeenLastCalledWith('backfill_host_publisher', {
      p_host: 'finance.yahoo.com',
      p_limit: 25,
    });
    expect(result).toEqual({ success: true, attributed: 56 });
  });

  it('keeps the approval when a later batch fails', async () => {
    supabase.rpc
      .mockResolvedValueOnce({ data: [{ publisher_id: 'p1', attributed: 25 }], error: null })
      .mockResolvedValueOnce({
        data: null,
        error: { code: '57014', message: 'canceling statement due to statement timeout' },
      });

    const result = await approvePublisherHost('finance.yahoo.com', 'Yahoo Finance');

    expect(result).toEqual({ success: true, attributed: 25 });
  });

  it('says the approval timed out and nothing was saved', async () => {
    supabase.rpc.mockResolvedValue({
      data: null,
      error: { code: '57014', message: 'canceling statement due to statement timeout' },
    });

    expect(await approvePublisherHost('tftc.io', 'TFTC')).toEqual({
      error: 'That took too long to save, so nothing changed. Try again in a minute.',
    });
  });

  it('names the site when an approval fails for an unknown reason', async () => {
    supabase.rpc.mockResolvedValue({ data: null, error: { code: 'XX000', message: 'internal error' } });

    expect(await approvePublisherHost('tftc.io', 'TFTC')).toEqual({ error: "Couldn't approve tftc.io." });
  });

  it('needs a name before approving', async () => {
    expect(await approvePublisherHost('coindesk.com', '  ')).toEqual({
      error: 'Give the publisher a name, as readers know it.',
    });
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  it('maps a host onto an existing publisher', async () => {
    supabase.rpc.mockResolvedValue({ data: [{ publisher_id: 'p1', attributed: 2 }], error: null });

    await mapHostToPublisher('au.investing.com', 'p1');

    expect(supabase.rpc).toHaveBeenCalledWith('map_host_to_publisher', {
      p_host: 'au.investing.com',
      p_publisher_id: 'p1',
    });
  });

  it('ignores only for a listed reason', async () => {
    expect(await ignorePublisherHost('medium.com', 'Medium', 'because')).toEqual({
      error: 'Pick why this site stays out of the Brief.',
    });

    await ignorePublisherHost('medium.com', '', 'personal_blog');
    expect(supabase.rpc).toHaveBeenCalledWith('ignore_publisher_host', {
      p_host: 'medium.com',
      p_name: 'medium.com',
      p_reason: 'personal_blog',
    });
  });
});
