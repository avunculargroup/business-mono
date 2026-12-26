import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ClientDataContext } from '@platform/data';
import { fakeClientRepositories, withEmptyReads } from '@/test/mocks/repositories';

let repositories: ClientDataContext;
vi.mock('@/lib/repositories', async () => {
  const actual = await vi.importActual<typeof import('@/lib/repositories')>('@/lib/repositories');
  return { ...actual, requireClientRepositories: vi.fn(async () => repositories) };
});

import { CLIENT_EDITIONS } from '@/lib/client-editions';
import GlossaryPage from './page';

beforeEach(() => {
  repositories = fakeClientRepositories();
});

describe('GlossaryPage', () => {
  it('groups the published terms, each linking to its entry with its summary', async () => {
    render(await GlossaryPage());

    expect(screen.getByRole('heading', { level: 1, name: 'Glossary' })).toBeInTheDocument();
    expect(screen.getByText(CLIENT_EDITIONS.corporate.copy.ledes.glossary)).toBeInTheDocument();
    for (const group of ['Indicators', 'Economy', 'Treasury']) {
      expect(screen.getByRole('heading', { level: 2, name: group })).toBeInTheDocument();
    }
    // A group with no published term is left out.
    expect(screen.queryByRole('heading', { level: 2, name: 'Bitcoin' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^RBA cash rate/ })).toHaveAttribute(
      'href',
      '/glossary/rba-cash-rate',
    );
  });

  it('says so when nothing is published', async () => {
    repositories = withEmptyReads(fakeClientRepositories(), { glossary: { terms: async () => [] } });
    render(await GlossaryPage());

    expect(
      screen.getByText(CLIENT_EDITIONS.corporate.copy.emptyStates.glossaryNone.headline),
    ).toBeInTheDocument();
  });
});
