import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ClientDataContext } from '@platform/data';
import { fakeClientRepositories } from '@/test/mocks/repositories';

let repositories: ClientDataContext;
vi.mock('@/lib/repositories', async () => {
  const actual = await vi.importActual<typeof import('@/lib/repositories')>('@/lib/repositories');
  return { ...actual, requireClientRepositories: vi.fn(async () => repositories) };
});
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

import { CLIENT_EDITIONS } from '@/lib/client-editions';
import ReportPage from './page';

const params = (slug: string) => ({ params: Promise.resolve({ slug }) });

beforeEach(() => {
  repositories = fakeClientRepositories();
});

describe('ReportPage', () => {
  it('shows our summary and key points, and links to the publisher in a new tab', async () => {
    render(await ReportPage(params('quarterly-review-of-markets')));

    expect(screen.getByRole('heading', { level: 1, name: 'Quarterly review of markets' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Our summary' })).toBeInTheDocument();
    expect(screen.getByText('Markets priced in tighter monetary policy.')).toBeInTheDocument();

    const read = screen.getByRole('link', { name: /Read it on example\.invalid/ });
    expect(read).toHaveAttribute('href', 'https://example.invalid/quarterly-review');
    expect(read).toHaveAttribute('target', '_blank');
    expect(screen.getByText(CLIENT_EDITIONS.corporate.copy.notes.reportEntry)).toBeInTheDocument();
  });

  it('names the format, and a PDF with its pages', async () => {
    render(await ReportPage(params('statement-on-monetary-policy')));

    expect(screen.getByText('PDF · 64 pages')).toBeInTheDocument();
  });

  it('is not found for a report that is not published', async () => {
    await expect(ReportPage(params('no-such-report'))).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
