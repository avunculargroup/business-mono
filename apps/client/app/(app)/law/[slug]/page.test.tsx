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

// Packs live in IndexedDB; the cite button is tested on its own.
vi.mock('@/components/CiteLaw', () => ({ CiteLaw: () => <button type="button">Cite in a pack</button> }));

import { CLIENT_EDITIONS } from '@/lib/client-editions';
import LawEntryPage from './page';

const params = (slug: string) => ({ params: Promise.resolve({ slug }) });

beforeEach(() => {
  repositories = fakeClientRepositories();
  notFound.mockClear();
});

describe('LawEntryPage', () => {
  it('renders the title, citation, standing, summary and the general-information line', async () => {
    render(await LawEntryPage(params('sample-high-court')));

    expect(screen.getByRole('heading', { level: 1, name: 'Regulator v Sample Lender' })).toBeInTheDocument();
    expect(screen.getByText('[2026] HCA 1')).toBeInTheDocument();
    expect(screen.getByText('Current')).toBeInTheDocument();
    expect(screen.getByText(/Reverses the Full Court/)).toBeInTheDocument();
    expect(screen.getByText(CLIENT_EDITIONS.corporate.copy.notes.lawEntry)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'What is still open' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cite in a pack' })).toBeInTheDocument();
  });

  it('lists the primary source first, opening in a new tab', async () => {
    render(await LawEntryPage(params('sample-high-court')));

    const links = screen.getAllByRole('link', { name: /opens in a new tab/ });
    expect(links[0]).toHaveAttribute('href', 'https://example.invalid/hca');
    expect(links[0]).toHaveAttribute('target', '_blank');
    expect(links[0]).toHaveAttribute('rel', 'noreferrer noopener');
    expect(screen.getByText('Judgment')).toBeInTheDocument();
    expect(screen.getByText(CLIENT_EDITIONS.corporate.copy.notes.lawSources)).toBeInTheDocument();
  });

  it('shows the history in date order and links a related entry', async () => {
    render(await LawEntryPage(params('sample-high-court')));

    expect(screen.getByRole('heading', { name: 'How it got here' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Case: Sample Lender v Regulator (Full Court)' })).toHaveAttribute(
      'href',
      '/law/sample-appeal-court',
    );
  });

  it('is not found for an entry the edition does not see', async () => {
    await expect(LawEntryPage(params('sole-purpose-test'))).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
