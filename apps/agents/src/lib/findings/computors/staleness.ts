// Staleness (ops only — never narrated in the client report): a metric has not
// updated within its cadence tolerance. Distinguishes a QUIET day from a BROKEN
// FEED day: a silent findings engine must be silent because nothing was
// material, never because a provider didn't land. Pure.

import type { Finding } from '@platform/shared';
import type { FindingConfig } from '../config.js';
import type { MetricSeries, ObservationBundle } from '../dataAccess.js';
import { findingId, UNSCORED } from './shared.js';

const EMPTY_BASELINE = { mean: 0, sd: 0, p05: 0, p50: 0, p95: 0 };

// Series that only print on US trading days — a Monday report's newest figure is
// Friday's, and a long weekend pushes that to four days.
const SESSION_CADENCE_KEYS = new Set(['etf_net_flow', 'etf_net_assets', 'etf_flow_streak']);

// Daily-valued series whose source publishes once a week. FRED's broad dollar
// index (H.10) lands each Monday afternoon US time with the prior week's values,
// so the newest point is up to ~11 days old just before the next release.
const WEEKLY_PUBLISHED_KEYS = new Set(['macro:dxy']);

// Monthly and quarterly prints are dated by period start and published weeks
// later (US M2 for October lands at the end of November). Judge them by when a
// new print last arrived — one release gap plus two weeks of slack, which also
// covers indicators polled weekly. Without a release date, fall back to the
// period date with room for the publication lag.
function freshnessBasis(series: MetricSeries): { date: string | null; tolerance: number } {
  const periodic = series.granularity === 'monthly' || series.granularity === 'quarterly';
  if (periodic && series.latestReleasedAt) {
    return { date: series.latestReleasedAt, tolerance: series.granularity === 'quarterly' ? 120 : 45 };
  }
  if (series.granularity === 'quarterly') return { date: series.latestObservedAt, tolerance: 220 };
  if (series.granularity === 'monthly') return { date: series.latestObservedAt, tolerance: 100 };
  if (WEEKLY_PUBLISHED_KEYS.has(series.key)) return { date: series.latestObservedAt, tolerance: 12 };
  // Daily macro series (FRED) skip weekends and holidays; so do ETF sessions.
  const tolerance = series.key.startsWith('macro:') || SESSION_CADENCE_KEYS.has(series.key) ? 5 : 2;
  return { date: series.latestObservedAt, tolerance };
}

function ageDays(asOf: string, latest: string): number {
  return Math.round(
    (new Date(`${asOf}T00:00:00Z`).getTime() - new Date(`${latest}T00:00:00Z`).getTime()) / 86_400_000,
  );
}

export function computeStaleness(bundle: ObservationBundle, _config: FindingConfig): Finding[] {
  const findings: Finding[] = [];

  for (const series of Object.values(bundle.series)) {
    const { date, tolerance } = freshnessBasis(series);
    // A series with no stored points at all is the ultimate stale feed.
    const age = date ? ageDays(bundle.asOf, date) : Infinity;
    if (age <= tolerance) continue;

    const observed = Number.isFinite(age) ? age : -1; // -1 = never observed
    findings.push({
      id: findingId('staleness', series.key, bundle.asOf),
      finding_type: 'staleness',
      metric_key: series.key,
      metric_group: series.group,
      period: series.granularity === 'daily' ? 'day' : series.granularity === 'monthly' ? 'month' : 'quarter',
      as_of: series.latestObservedAt ?? bundle.asOf,
      window_days: tolerance,
      observed,
      baseline: EMPTY_BASELINE,
      unusualness: 0,
      magnitude_norm: 0,
      persistence_periods: 0,
      direction: 'flat_break',
      materiality: UNSCORED,
      compliance_class: 'informational',
      allowed_vocab: [],
      narration_hint: {
        means:
          observed === -1
            ? `${series.label} has no stored observations`
            : `${series.label} has not updated in ${observed} days (tolerance ${tolerance})`,
        verdict_allowed: false,
      },
      evidence_refs: [`key:${series.key}`, `date:${series.latestObservedAt ?? 'never'}`],
    });
  }

  return findings;
}
