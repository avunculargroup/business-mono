import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createFakeRepositories, type FakeRepositories } from '@/test/mocks/repositories';

let repositories: FakeRepositories;
vi.mock('@/lib/repositories', () => ({ getRepositories: vi.fn(async () => repositories) }));

// The panels have their own tests; this file is about the read and the hand-off.
vi.mock('./TrendValuation', () => ({
  TrendValuation: ({ series }: { series: unknown[] }) => <div data-testid="trend" data-n={series.length} />,
}));
vi.mock('./MacroIndicators', () => ({
  MacroIndicators: ({ latest, series }: { latest: unknown[]; series: unknown[] }) => (
    <div data-testid="macro" data-latest={latest.length} data-n={series.length} />
  ),
}));
vi.mock('./OnchainIndicators', () => ({
  OnchainIndicators: ({ series }: { series: unknown[] }) => <div data-testid="onchain" data-n={series.length} />,
}));

import { DashboardIndicators } from './DashboardIndicators';

beforeEach(() => {
  repositories = createFakeRepositories();
});

describe('DashboardIndicators', () => {
  it('reads the indicator block once and hands each panel its slice', async () => {
    const point = { indicatorId: 'i', key: 'hash_rate', shortLabel: 'Hash', observedAt: '2026-12-01', value: 1 };
    repositories.indicators.getDashboard.mockResolvedValue({
      macroLatest: [{}],
      macroSeries: [{}, {}],
      onchainLatest: [],
      onchainSeries: [point, point, point],
    });

    render(await DashboardIndicators());

    expect(repositories.indicators.getDashboard).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('trend')).toHaveAttribute('data-n', '3');
    expect(screen.getByTestId('macro')).toHaveAttribute('data-latest', '1');
    expect(screen.getByTestId('macro')).toHaveAttribute('data-n', '2');
    expect(screen.getByTestId('onchain')).toHaveAttribute('data-n', '3');
  });
});
