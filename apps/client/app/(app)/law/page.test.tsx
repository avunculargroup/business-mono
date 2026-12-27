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
import LawPage from './page';

const search = (kind?: string) => ({ searchParams: Promise.resolve(kind ? { kind } : {}) });

beforeEach(() => {
  repositories = fakeClientRepositories();
});

describe('LawPage', () => {
  it('lists legislation, then cases newest first, each with its standing', async () => {
    render(await LawPage(search()));

    expect(screen.getByRole('heading', { level: 1, name: 'Law and rulings' })).toBeInTheDocument();
    expect(screen.getByText(CLIENT_EDITIONS.corporate.copy.ledes.law)).toBeInTheDocument();

    const headings = screen
      .getAllByRole('heading', { level: 2 })
      .map((one) => one.textContent)
      .filter((text) => ['Legislation', 'Rulings', 'Cases'].includes(text ?? ''));
    expect(headings).toEqual(['Legislation', 'Cases']);

    const cases = within(screen.getByRole('region', { name: 'Cases' }))
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));
    expect(cases).toEqual(['/law/sample-high-court', '/law/sample-appeal-court']);
    expect(screen.getByText('Overturned')).toBeInTheDocument();
    expect(screen.getByText('Not yet in force')).toBeInTheDocument();
  });

  it('shows a corporate subscriber no entry for trustees only', async () => {
    render(await LawPage(search()));

    expect(screen.queryByText('Sole purpose test')).not.toBeInTheDocument();
  });

  it('shows a trustee the trustee entries and not the corporate ones', async () => {
    repositories = fakeClientRepositories('smsf');
    render(await LawPage(search()));

    expect(screen.getByText('Sole purpose test')).toBeInTheDocument();
    expect(screen.queryByText('Digital asset platforms')).not.toBeInTheDocument();
  });

  it('narrows to one kind through the URL, and ignores a kind it does not know', async () => {
    render(await LawPage(search('case')));
    expect(screen.queryByRole('region', { name: 'Legislation' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cases' })).toHaveAttribute('aria-current', 'page');

    render(await LawPage(search('nonsense')));
    expect(screen.getAllByRole('region', { name: 'Legislation' }).length).toBeGreaterThan(0);
  });

  it('says so when nothing is published', async () => {
    repositories = withEmptyReads(fakeClientRepositories(), { law: { entries: async () => [] } });
    render(await LawPage(search()));

    expect(screen.getByText(CLIENT_EDITIONS.corporate.copy.emptyStates.lawNone.headline)).toBeInTheDocument();
  });
});
