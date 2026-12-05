import { getRepositories } from '@/lib/repositories';
import { resolveReadContext } from '@platform/data-supabase';
import { TrendValuation } from './TrendValuation';
import { MacroIndicators } from './MacroIndicators';
import { OnchainIndicators } from './OnchainIndicators';

/** Trend/valuation, macro and on-chain panels: one repository read, three panels. */
export async function DashboardIndicators() {
  const repositories = await getRepositories();
  const indicators = await repositories.indicators.getDashboard(resolveReadContext());

  return (
    <>
      <TrendValuation latest={indicators.onchainLatest} series={indicators.onchainSeries} />
      <MacroIndicators latest={indicators.macroLatest} series={indicators.macroSeries} />
      <OnchainIndicators latest={indicators.onchainLatest} series={indicators.onchainSeries} />
    </>
  );
}
