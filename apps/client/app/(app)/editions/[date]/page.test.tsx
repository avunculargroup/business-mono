import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ClientDataContext } from '@platform/data';
import { fakeClientRepositories, withEmptyReads } from '@/test/mocks/repositories';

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
import EditionPage from './page';

const params = (date: string) => ({ params: Promise.resolve({ date }) });

beforeEach(() => {
  repositories = fakeClientRepositories();
  notFound.mockClear();
});

async function fixtureDates() {
  const archive = await repositories.brief.archive({ asOf: new Date() });
  const populated = archive.items.find((brief) => !brief.isQuietDay)!;
  const quiet = archive.items.find((brief) => brief.isQuietDay)!;
  return { populated: populated.publishedAt.slice(0, 10), quiet: quiet.publishedAt.slice(0, 10) };
}

describe('EditionPage', () => {
  it('renders the report and findings as published', async () => {
    const { populated } = await fixtureDates();
    render(await EditionPage(params(populated)));

    expect(screen.getByRole('heading', { level: 1, name: 'The Brief' })).toBeInTheDocument();
    expect(screen.getByText('3 findings.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Report/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Findings/ })).toBeInTheDocument();
    expect(
      screen.getByText('An attestation did not arrive on its usual cadence'),
    ).toBeInTheDocument();
  });

  it('says what it does not reconstruct, and shows neither live section', async () => {
    const { populated } = await fixtureDates();
    render(await EditionPage(params(populated)));

    expect(screen.getByText(CLIENT_EDITIONS.corporate.copy.pastEditionMargin.report)).toBeInTheDocument();
    expect(document.getElementById('changes')).toBeNull();
    expect(document.getElementById('indicators')).toBeNull();
  });

  it('renders a quiet day as a quiet day', async () => {
    const { quiet } = await fixtureDates();
    render(await EditionPage(params(quiet)));

    expect(screen.getByText(CLIENT_EDITIONS.corporate.copy.emptyStates.pastQuiet.headline)).toBeInTheDocument();
    expect(screen.getByText(CLIENT_EDITIONS.corporate.copy.pastEditionMargin.report)).toBeInTheDocument();
  });

  it('ends with the way to the archive and to today', async () => {
    const { populated } = await fixtureDates();
    render(await EditionPage(params(populated)));

    expect(screen.getByText(/^That's the Brief for /)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All editions' })).toHaveAttribute('href', '/editions');
    expect(screen.getByRole('link', { name: "Today's Brief" })).toHaveAttribute('href', '/');
  });

  it('is a 404 for a malformed date, without a read', async () => {
    const byDate = vi.fn(async () => null);
    repositories = withEmptyReads(fakeClientRepositories(), { brief: { byDate } });

    for (const date of ['latest', '2026-13-01', '2026-02-30']) {
      await expect(EditionPage(params(date))).rejects.toThrow('NEXT_NOT_FOUND');
    }
    expect(byDate).not.toHaveBeenCalled();
  });

  it('is a 404 for a date with no edition', async () => {
    await expect(EditionPage(params('1900-01-01'))).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('takes its margin copy from the edition config', async () => {
    const { populated } = await fixtureDates();
    render(await EditionPage(params(populated)));

    const margin = CLIENT_EDITIONS.corporate.copy.pastEditionMargin;
    expect(screen.getByText(margin.report)).toBeInTheDocument();
    expect(screen.getByText(margin.findings)).toBeInTheDocument();
  });
});
