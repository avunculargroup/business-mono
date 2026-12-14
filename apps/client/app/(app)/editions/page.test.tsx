import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { Brief, ClientDataContext, QueryOptions } from '@platform/data';
import { fakeClientRepositories, withEmptyReads } from '@/test/mocks/repositories';

let repositories: ClientDataContext;
vi.mock('@/lib/repositories', async () => {
  const actual = await vi.importActual<typeof import('@/lib/repositories')>('@/lib/repositories');
  return { ...actual, requireClientRepositories: vi.fn(async () => repositories) };
});

import { CLIENT_EDITIONS } from '@/lib/client-editions';
import EditionsPage from './page';

const at = (page?: string) => ({ searchParams: Promise.resolve(page ? { page } : {}) });

function brief(id: string, publishedAt: string, overrides: Partial<Brief> = {}): Brief {
  return { id, publishedAt, narration: 'Narration.', findings: [], isQuietDay: false, ...overrides };
}

/** An archive of `briefs`, sliced the way an adapter would, with the call recorded. */
function withArchive(briefs: Brief[]) {
  const archive = vi.fn(async (_ctx: unknown, opts?: QueryOptions) => {
    const offset = opts?.offset ?? 0;
    const items = briefs.slice(offset, offset + (opts?.limit ?? briefs.length));
    return { items, total: briefs.length, hasMore: offset + items.length < briefs.length };
  });
  repositories = withEmptyReads(fakeClientRepositories(), { brief: { archive } });
  return archive;
}

beforeEach(() => {
  repositories = fakeClientRepositories();
});

describe('EditionsPage', () => {
  it('groups editions by month, newest first, each linking to its date', async () => {
    withArchive([
      brief('a', '2026-12-02'),
      brief('b', '2026-12-01'),
      brief('c', '2026-11-30'),
    ]);
    render(await EditionsPage(at()));

    const months = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(months).toEqual(['December 2026', 'November 2026']);
    expect(screen.getByRole('link', { name: /Wednesday 2 December 2026/ })).toHaveAttribute(
      'href',
      '/editions/2026-12-02',
    );
  });

  it('lists a quiet day and says so, rather than leaving it out', async () => {
    withArchive([brief('q', '2026-12-02', { isQuietDay: true, narration: '' })]);
    render(await EditionsPage(at()));

    expect(screen.getByRole('link', { name: /Quiet day/ })).toHaveAttribute(
      'href',
      '/editions/2026-12-02',
    );
  });

  it('pages thirty at a time and offers the way back', async () => {
    const days = Array.from({ length: 31 }, (_, i) =>
      brief(`d${i}`, new Date(Date.UTC(2026, 11, 31 - i)).toISOString().slice(0, 10)),
    );
    const archive = withArchive(days);

    render(await EditionsPage(at()));
    expect(archive).toHaveBeenLastCalledWith(expect.anything(), { limit: 30, offset: 0 });
    expect(screen.getByRole('link', { name: 'Older editions' })).toHaveAttribute(
      'href',
      '/editions?page=2',
    );
    expect(screen.queryByRole('link', { name: 'Newer editions' })).not.toBeInTheDocument();
  });

  it('reads the second page from its offset', async () => {
    const days = Array.from({ length: 31 }, (_, i) =>
      brief(`d${i}`, new Date(Date.UTC(2026, 11, 31 - i)).toISOString().slice(0, 10)),
    );
    const archive = withArchive(days);

    render(await EditionsPage(at('2')));
    expect(archive).toHaveBeenLastCalledWith(expect.anything(), { limit: 30, offset: 30 });
    expect(screen.getByRole('link', { name: 'Newer editions' })).toHaveAttribute('href', '/editions');
    expect(screen.queryByRole('link', { name: 'Older editions' })).not.toBeInTheDocument();
  });

  it('treats a nonsense page number as the first page', async () => {
    const archive = withArchive([brief('a', '2026-12-02')]);
    render(await EditionsPage(at('-4')));

    expect(archive).toHaveBeenLastCalledWith(expect.anything(), { limit: 30, offset: 0 });
  });

  it('says nothing has published yet when the archive is empty', async () => {
    withArchive([]);
    render(await EditionsPage(at()));

    expect(screen.getByText(CLIENT_EDITIONS.corporate.copy.emptyStates.editionsNone.headline)).toBeInTheDocument();
  });

  it('reads the fixture archive end to end', async () => {
    render(await EditionsPage(at()));

    expect(screen.getAllByRole('listitem').length).toBeGreaterThan(1);
  });

  it('takes its lede from the edition config', async () => {
    render(await EditionsPage(at()));

    expect(screen.getByText(CLIENT_EDITIONS.corporate.copy.ledes.editions)).toBeInTheDocument();
  });
});
