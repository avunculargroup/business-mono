import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type { ClientDataContext, LibrarySection } from '@platform/data';
import { fakeClientRepositories, withEmptyReads } from '@/test/mocks/repositories';

let repositories: ClientDataContext;
vi.mock('@/lib/repositories', async () => {
  const actual = await vi.importActual<typeof import('@/lib/repositories')>('@/lib/repositories');
  return { ...actual, requireClientRepositories: vi.fn(async () => repositories) };
});

import { CLIENT_EDITIONS } from '@/lib/client-editions';
import LibraryPage from './page';

const entry = {
  slug: 'e1',
  title: 'Entry one',
  body: 'Body.',
  regulatoryReferences: [],
  lastReviewedAt: '2026-11-01',
  reviewDueDate: null,
};

const sections: LibrarySection[] = [
  { key: 'accounting', title: 'Accounting', entries: [entry, { ...entry, slug: 'e2' }] },
  { key: 'empty', title: 'Empty section', entries: [] },
  { key: 'custody', title: 'Custody', entries: [{ ...entry, slug: 'e3' }] },
];

beforeEach(() => {
  repositories = withEmptyReads(fakeClientRepositories(), {
    library: { sections: async () => sections },
  });
});

describe('LibraryPage', () => {
  it('indexes populated sections only, with their entry counts', async () => {
    render(await LibraryPage());

    const index = screen.getByRole('navigation', { name: 'Library sections' });
    const links = within(index).getAllByRole('link');
    expect(links.map((a) => a.textContent)).toEqual(['Accounting2', 'Custody1']);
    expect(index.textContent).not.toContain('Empty section');
  });

  it('points each index entry at a section id that exists', async () => {
    render(await LibraryPage());

    const index = screen.getByRole('navigation', { name: 'Library sections' });
    for (const link of within(index).getAllByRole('link')) {
      const id = link.getAttribute('href')!.replace(/^#/, '');
      expect(document.getElementById(id)).not.toBeNull();
    }
  });

  it('keeps entries as disclosures with their review date', async () => {
    render(await LibraryPage());

    expect(screen.getAllByText('Entry one')).toHaveLength(3);
    expect(document.querySelectorAll('details')).toHaveLength(3);
    expect(screen.getAllByText(/Reviewed/).length).toBe(3);
  });

  it('states that nothing is published, with no index', async () => {
    repositories = withEmptyReads(fakeClientRepositories(), {
      library: { sections: async () => [] },
    });
    render(await LibraryPage());

    expect(screen.getByText(CLIENT_EDITIONS.corporate.copy.emptyStates.libraryNone.headline)).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it.each(['corporate', 'smsf'] as const)('shows the %s Library lede', async (edition) => {
    repositories = withEmptyReads(fakeClientRepositories(edition), {
      library: { sections: async () => sections },
    });
    render(await LibraryPage());

    expect(screen.getByText(CLIENT_EDITIONS[edition].copy.ledes.library)).toBeInTheDocument();
  });
});
