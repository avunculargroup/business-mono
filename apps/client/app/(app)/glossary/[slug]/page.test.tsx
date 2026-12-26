import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ClientDataContext } from '@platform/data';
import { fakeClientRepositories } from '@/test/mocks/repositories';

let repositories: ClientDataContext;
vi.mock('@/lib/repositories', async () => {
  const actual = await vi.importActual<typeof import('@/lib/repositories')>('@/lib/repositories');
  return { ...actual, requireClientRepositories: vi.fn(async () => repositories) };
});

const notFound = vi.fn(() => {
  throw new Error('NEXT_NOT_FOUND');
});
vi.mock('next/navigation', () => ({ notFound: () => notFound() }));

import { CLIENT_EDITIONS } from '@/lib/client-editions';
import GlossaryEntryPage from './page';

const params = (slug: string) => ({ params: Promise.resolve({ slug }) });

beforeEach(() => {
  repositories = fakeClientRepositories();
  notFound.mockClear();
});

describe('GlossaryEntryPage', () => {
  it('renders the term, its summary and the general-information line', async () => {
    render(await GlossaryEntryPage(params('rba-cash-rate')));

    expect(screen.getByRole('heading', { level: 1, name: 'RBA cash rate' })).toBeInTheDocument();
    expect(
      screen.getByText(/The interest rate the Reserve Bank of Australia targets/),
    ).toBeInTheDocument();
    expect(screen.getByText(CLIENT_EDITIONS.corporate.copy.notes.glossaryEntry)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Glossary' })).toHaveAttribute('href', '/glossary');
  });

  it('opens each explainer in a new tab, and marks the video as one', async () => {
    render(await GlossaryEntryPage(params('rba-cash-rate')));

    const article = screen.getByRole('link', { name: /What is Monetary Policy\?/ });
    expect(article).toHaveAttribute('href', 'https://example.invalid/monetary-policy');
    expect(article).toHaveAttribute('target', '_blank');
    expect(article).toHaveAttribute('rel', 'noreferrer noopener');
    expect(article).toHaveAccessibleName(/opens in a new tab/);
    expect(screen.getByText('Video · About 8 min')).toBeInTheDocument();
    expect(screen.getByText(/does not endorse them/)).toBeInTheDocument();
  });

  it('links related terms and says where an indicator term appears', async () => {
    render(await GlossaryEntryPage(params('rba-cash-rate')));

    expect(screen.getByRole('link', { name: 'Treasury policy' })).toHaveAttribute(
      'href',
      '/glossary/treasury-policy',
    );
    expect(screen.getByRole('link', { name: 'Indicators' })).toHaveAttribute('href', '/indicators');
  });

  it('leaves out the parts an entry does not have', async () => {
    render(await GlossaryEntryPage(params('treasury-policy')));

    expect(screen.queryByRole('heading', { name: 'Explainers' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Related terms' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Where it appears in Minute' })).not.toBeInTheDocument();
  });

  it('is not found for a term that is not published', async () => {
    await expect(GlossaryEntryPage(params('no-such-term'))).rejects.toThrow('NEXT_NOT_FOUND');
    expect(notFound).toHaveBeenCalled();
  });
});
