import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createFakeSupabase, type FakeSupabaseClient } from '@/test/mocks/supabase';
import {
  createFakeRepositories,
  fakeContentCard,
  fakeContentDetail,
  type FakeRepositories,
} from '@/test/mocks/repositories';
import type { ContentInboxProps } from '@/components/content/ContentInbox';

let repositories: FakeRepositories;
let supabase: FakeSupabaseClient;
vi.mock('@/lib/repositories', () => ({ getRepositories: vi.fn(async () => repositories) }));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => supabase) }));

// Stub the interactive inbox and the draft pane: this test is about which
// reads the URL turns into and what reaches the inbox.
let inboxProps: ContentInboxProps | null = null;
vi.mock('@/components/content/ContentInbox', () => ({
  ContentInbox: (props: ContentInboxProps) => {
    inboxProps = props;
    return <div data-testid="inbox">{props.draft}</div>;
  },
}));
vi.mock('@/components/content/DraftPane', () => ({
  DraftPane: ({ item }: { item: { slug: string } }) => <div data-testid="draft">{item.slug}</div>,
}));

import ContentPage from './page';

const cards = [
  fakeContentCard({
    id: '1',
    slug: 'chris-li',
    newsItemId: 's1',
    accountName: 'Chris (LinkedIn)',
    createdAt: '2026-12-01T19:40:00Z',
  }),
  fakeContentCard({
    id: '2',
    slug: 'chris-x',
    newsItemId: 's1',
    accountName: 'Chris (X)',
    platform: 'twitter_x',
    createdAt: '2026-12-01T19:41:00Z',
  }),
  fakeContentCard({
    id: '3',
    slug: 'carri-li',
    newsItemId: 's2',
    accountName: 'Carri (LinkedIn)',
    createdAt: '2026-11-30T19:40:00Z',
  }),
  fakeContentCard({ id: '4', slug: 'loose', newsItemId: null, accountName: null, createdAt: '2026-11-29T19:40:00Z' }),
];

const page = async (params: Record<string, string> = {}) =>
  render(await ContentPage({ searchParams: Promise.resolve(params) }));

beforeEach(() => {
  supabase = createFakeSupabase();
  repositories = createFakeRepositories();
  repositories.content.listCards.mockResolvedValue({ items: cards, total: cards.length, hasMore: false });
  repositories.content.countByStatus.mockResolvedValue({ draft: 4 });
  repositories.content.getDetail.mockImplementation(async (_ctx: unknown, slug: string) => fakeContentDetail({ slug }));
  inboxProps = null;
});

describe('ContentPage', () => {
  it('asks only for the shown stage, and for the counts once', async () => {
    await page({ stage: 'scheduled' });

    expect(repositories.content.listCards).toHaveBeenCalledWith(expect.anything(), {
      statuses: ['approved', 'scheduled'],
    });
    expect(repositories.content.countByStatus).toHaveBeenCalledTimes(1);
    expect(inboxProps?.stage).toBe('scheduled');
  });

  it('defaults to Drafts, ideas included', async () => {
    await page();

    expect(repositories.content.listCards).toHaveBeenCalledWith(expect.anything(), { statuses: ['idea', 'draft'] });
  });

  it('groups variants into stories and opens the first one beside the list', async () => {
    await page();

    expect(inboxProps?.stories.map((s) => s.key)).toEqual(['s1', 's2', '4']);
    expect(repositories.content.getDetail).toHaveBeenCalledWith(expect.anything(), 'chris-li');
    expect(screen.getByTestId('draft')).toHaveTextContent('chris-li');
    // Nothing was chosen: on a phone the list shows first.
    expect(inboxProps?.showDraft).toBe(false);
  });

  it('opens the chosen item and tells the inbox to show it full screen on a phone', async () => {
    await page({ item: 'carri-li' });

    expect(repositories.content.getDetail).toHaveBeenCalledWith(expect.anything(), 'carri-li');
    expect(inboxProps?.selectedSlug).toBe('carri-li');
    expect(inboxProps?.showDraft).toBe(true);
  });

  it('filters to one owner, but offers every owner in the stage', async () => {
    await page({ account: 'Chris' });

    expect(inboxProps?.owners).toEqual(['Carri', 'Chris', 'Unassigned']);
    expect(inboxProps?.stories.map((s) => s.key)).toEqual(['s1']);
    expect(inboxProps?.stories[0].cards).toHaveLength(2);
  });

  it('filters to drafts with no account', async () => {
    await page({ account: 'Unassigned' });

    expect(inboxProps?.stories.map((s) => s.key)).toEqual(['4']);
  });

  it('says so when a linked item has gone', async () => {
    repositories.content.getDetail.mockResolvedValue(null);

    await page({ item: 'gone' });

    expect(screen.getByText('This draft is no longer here.')).toBeInTheDocument();
  });

  it('reads no draft for an empty stage', async () => {
    repositories.content.listCards.mockResolvedValue({ items: [], total: 0, hasMore: false });

    await page({ stage: 'published' });

    expect(repositories.content.getDetail).not.toHaveBeenCalled();
  });
});
