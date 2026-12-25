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
import IndicatorsPage from './page';

function card(label: string): HTMLElement {
  return screen.getByRole('heading', { name: label }).closest('article')!;
}

beforeEach(() => {
  repositories = fakeClientRepositories();
});

describe('IndicatorsPage', () => {
  it('states each series\' change since its previous observation', async () => {
    render(await IndicatorsPage());

    const btc = card('Bitcoin spot price (AUD)');
    expect(btc).toHaveTextContent('+1,222 AUD since');
    expect(btc.textContent).not.toMatch(/[▲▼↑↓]/);
  });

  it('says so when only one observation is held, rather than inventing a comparison', async () => {
    render(await IndicatorsPage());

    const rate = card('RBA cash rate target');
    expect(rate).toHaveTextContent('No previous observation held');
  });

  it('reads one row per series, not the series history', async () => {
    const series = vi.fn(repositories.indicators.series);
    repositories = withEmptyReads(repositories, { indicators: { series } });
    render(await IndicatorsPage());

    expect(series).not.toHaveBeenCalled();
  });

  it('states that no series is reporting when none is', async () => {
    repositories = withEmptyReads(fakeClientRepositories(), {
      indicators: { latest: async () => [] },
    });
    render(await IndicatorsPage());

    expect(screen.getByText(CLIENT_EDITIONS.corporate.copy.emptyStates.indicatorsNone.headline)).toBeInTheDocument();
  });

  it('takes its lede from the edition config', async () => {
    render(await IndicatorsPage());

    expect(screen.getByText(CLIENT_EDITIONS.corporate.copy.ledes.indicators)).toBeInTheDocument();
  });
});
