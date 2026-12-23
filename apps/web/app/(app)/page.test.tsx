import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

// Every data-dependent block suspends forever. What this file checks is that
// the page does not wait for any of them: the header and each block's own
// fallback paint while all of them are still pending.
const never = new Promise<never>(() => {});
function Pending(): never {
  throw never;
}

vi.mock('@/components/dashboard/FearGreedIndicator', () => ({ FearGreedIndicator: Pending }));
vi.mock('@/components/dashboard/BitcoinPriceAUD', () => ({ BitcoinPriceAUD: Pending }));
vi.mock('@/components/dashboard/BitcoinPriceUSD', () => ({ BitcoinPriceUSD: Pending }));
vi.mock('@/components/dashboard/BlockHeight', () => ({ BlockHeight: Pending }));
vi.mock('@/components/dashboard/OpenRouterCredits', () => ({ OpenRouterCredits: Pending }));
vi.mock('@/components/dashboard/WebsiteTrafficCard', () => ({ WebsiteTrafficCard: Pending }));
vi.mock('@/components/dashboard/SubscribersCard', () => ({ SubscribersCard: Pending }));
vi.mock('@/components/dashboard/MinuteUsageCard', () => ({ MinuteUsageCard: Pending }));
vi.mock('@/components/dashboard/DashboardIndicators', () => ({ DashboardIndicators: Pending }));
vi.mock('@/components/dashboard/DashboardRoutines', () => ({ DashboardRoutines: Pending }));
vi.mock('@/components/dashboard/QuickAddCard', () => ({ QuickAddCard: Pending }));
vi.mock('@/components/dashboard/OpenTasksCard', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/dashboard/OpenTasksCard')>()),
  OpenTasksCard: Pending,
}));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('@/lib/repositories', () => ({ getPrincipal: vi.fn(), getRepositories: vi.fn() }));

import DashboardPage from './page';

describe('DashboardPage', () => {
  it('renders the header while every block is still loading', () => {
    render(<DashboardPage />);

    // The mobile logo sits inside the h1, so match on text rather than name.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Dashboard');
    // The open-tasks fallback carries the card's real header.
    expect(screen.getByRole('heading', { name: 'Open Tasks' })).toBeInTheDocument();
  });

  it('gives each banner card its own boundary', () => {
    render(<DashboardPage />);

    // 5 banner cards + 3 audience cards + indicators + open tasks + routines + quick-add.
    expect(screen.getAllByRole('status', { name: 'Loading' })).toHaveLength(12);
  });
});
