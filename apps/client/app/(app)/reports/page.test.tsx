import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type { ClientDataContext } from '@platform/data';
import { fakeClientRepositories, withEmptyReads } from '@/test/mocks/repositories';

let repositories: ClientDataContext;
vi.mock('@/lib/repositories', async () => {
  const actual = await vi.importActual<typeof import('@/lib/repositories')>('@/lib/repositories');
  return { ...actual, requireClientRepositories: vi.fn(async () => repositories) };
});

import { CLIENT_EDITIONS } from '@/lib/client-editions';
import ReportsPage from './page';

const search = (publisher?: string) => ({
  searchParams: Promise.resolve(publisher ? { publisher } : {}),
});

beforeEach(() => {
  repositories = fakeClientRepositories();
});

describe('ReportsPage', () => {
  it('sets the latest report apart, then lists the rest by when they came', async () => {
    render(await ReportsPage(search()));

    expect(screen.getByRole('heading', { level: 1, name: 'Reports' })).toBeInTheDocument();
    expect(screen.getByText(CLIENT_EDITIONS.corporate.copy.ledes.reports)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Quarterly review of markets' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /^This week/ })).toBeInTheDocument();

    const links = screen
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'))
      .filter((href) => href?.startsWith('/reports/'));
    expect(links).toEqual([
      '/reports/quarterly-review-of-markets',
      '/reports/business-holdings-of-bitcoin',
      '/reports/statement-on-monetary-policy',
    ]);
  });

  it('offers each publisher as a filter, with its count', async () => {
    render(await ReportsPage(search()));

    const nav = screen.getByRole('navigation', { name: 'Publishers' });
    expect(within(nav).getByRole('link', { name: /All publishers/ })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: /^River/ })).toHaveAttribute('href', '/reports?publisher=River');
  });

  it('narrows the list to one publisher', async () => {
    render(await ReportsPage(search('River')));

    expect(screen.getByRole('heading', { level: 2, name: 'Business holdings of bitcoin' })).toBeInTheDocument();
    expect(screen.queryByText('Quarterly review of markets')).not.toBeInTheDocument();
  });

  it('ignores a publisher with no report', async () => {
    render(await ReportsPage(search('Nobody')));

    expect(screen.getByRole('heading', { level: 2, name: 'Quarterly review of markets' })).toBeInTheDocument();
  });

  it('says so when there are no reports yet', async () => {
    repositories = withEmptyReads(fakeClientRepositories(), { reports: { list: async () => [] } });
    render(await ReportsPage(search()));

    expect(screen.getByText(CLIENT_EDITIONS.corporate.copy.emptyStates.reportsNone.headline)).toBeInTheDocument();
  });
});
