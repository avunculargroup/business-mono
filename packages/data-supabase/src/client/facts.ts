import type {
  AbsentFact,
  ComplianceClass,
  Fact,
  ReadContext,
  ResolvedFacts,
} from '@platform/data';
import type { Database } from '@platform/db';
import { macroMetricKey } from '@platform/shared';
import { requireDisclosure, type ClientAdapterContext } from './context';

/**
 * The fact registry.
 *
 * Assumption A6 in the spec bundle asks for the available keys to be enumerated
 * before templates are written against them, and for missing facts to be a
 * backlog rather than a blocker. This is that enumeration: an explicit map from
 * the stable fact key a template binds to the indicator row behind it.
 *
 * Explicit rather than derived, for two reasons. A template referencing
 * `btc_spot_aud` should keep working when the series behind it is re-sourced,
 * which means the key cannot be the provider's. And a fact reaching a board
 * paper should be a decision someone made once, not whatever happened to be in
 * the indicators table that morning.
 *
 * `complianceClass` is declared here because no indicator table carries one.
 * Only `neutral` and `valuation_adjacent` facts are servable at all — an
 * `advice_adjacent` or `solvency_adjacent` fact would need the Lex gate that
 * `ecosystem_changes` has and indicators do not, so rather than serve one
 * ungated, the registry cannot express it. That is the type system doing the
 * work again.
 */
export interface FactSource {
  /**
   * Where it is read from: an indicator table, or (`trend`) a column of
   * `v_btc_trend`, for figures derived from the price series in the database
   * and never stored as observations.
   */
  kind: 'onchain' | 'macro' | 'trend';
  /**
   * The platform's unified metric key: `onchain_indicators.key` unprefixed, or
   * `macro:<slug of short_label>` via `macroMetricKey`.
   *
   * It was `economic_indicators.provider_series_code` for macro, which could
   * never have resolved: that column is NULL for the RBA cash rate, AU broad
   * money and gold — three of the ten active rows — and the two refs written
   * against it, `AU_CASH_RATE` and `AU_CPI_ANNUAL`, are not values of it or of
   * any other column. Both facts resolved to `AbsentFact` on every pack ever
   * generated. `macroMetricKey` is the scheme the findings engine, the
   * divergence-pair seeds and the Brief already share; there is no second one.
   *
   * For `trend`, the `v_btc_trend` column.
   */
  ref: string;
  label: string;
  basis: Fact['basis'];
  complianceClass: Extract<ComplianceClass, 'neutral' | 'valuation_adjacent'>;
  expectedCadenceDays: number;
  /**
   * Unit and decimals for a `trend` fact. The indicator tables carry these per
   * row; a view column has no row to carry them, so the registry does.
   */
  unit?: string;
  decimals?: number;
}

export const FACT_SOURCES: Readonly<Record<string, FactSource>> = Object.freeze({
  btc_spot_aud: {
    kind: 'onchain',
    ref: 'btc_price_aud',
    label: 'Bitcoin spot price (AUD)',
    basis: 'observed',
    complianceClass: 'valuation_adjacent',
    expectedCadenceDays: 1,
  },
  btc_spot_usd: {
    kind: 'onchain',
    ref: 'btc_price_usd',
    label: 'Bitcoin spot price (USD)',
    basis: 'observed',
    complianceClass: 'valuation_adjacent',
    expectedCadenceDays: 1,
  },
  btc_realised_vol_90d: {
    // It was `kind: 'onchain', ref: 'realised_vol_90d'`, an indicator that was
    // never created — the only volatility indicator is `realized_vol_30d`, and
    // that is derived in `v_btc_trend` with no observations stored — so this
    // resolved to an AbsentFact on every pack ever generated. The 90-day figure
    // is now a column of the same view, computed the same way.
    kind: 'trend',
    ref: 'realized_vol_90d',
    label: 'Realised volatility, 90 day',
    basis: 'derived',
    complianceClass: 'valuation_adjacent',
    expectedCadenceDays: 1,
    unit: 'percent',
    decimals: 1,
  },
  au_cpi_annual: {
    kind: 'macro',
    // 'AU CPI' is seeded inactive with no observations — the ABS adapter does
    // not exist yet — so this resolves to an AbsentFact until it does. That is
    // the correct answer and a different one from the wrong ref it had: the
    // pack now says the series is not answering rather than that the key is
    // not cleared.
    ref: 'macro:au_cpi',
    label: 'Australian CPI, annual',
    basis: 'reported',
    complianceClass: 'neutral',
    expectedCadenceDays: 92,
  },
  au_cash_rate: {
    kind: 'macro',
    ref: 'macro:rba_cash_rate',
    label: 'RBA cash rate target',
    basis: 'reported',
    complianceClass: 'neutral',
    expectedCadenceDays: 35,
  },
});

/** Keys a template may bind. Validation rejects anything outside this set. */
export const KNOWN_FACT_KEYS: readonly string[] = Object.freeze(Object.keys(FACT_SOURCES));

type ObservationRow = {
  value: number | null;
  at: string | null;
  decimals: number | null;
  unit: string | null;
  provider: string | null;
  label: string | null;
};

/**
 * Formats a value for display, once, here.
 *
 * The single place a number becomes a string. Everything downstream receives
 * the string, so no component and no template can reformat, round, or do
 * arithmetic on it — which is the whole reason `Fact.value` is typed the way it
 * is.
 */
function format(value: number, decimals: number | null, unit: string | null): string {
  const digits = decimals ?? 2;
  const formatted = new Intl.NumberFormat('en-AU', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
  // Both tables spell it `percent`; `'%'` is in neither, so this branch matched
  // nothing live and eight active series rendered a bare number. The literal is
  // kept because it costs nothing and a fixture may still use it.
  return isPercent(unit) ? `${formatted}%` : formatted;
}

function isPercent(unit: string | null): boolean {
  return unit === 'percent' || unit === '%';
}

/**
 * The latest current observation, not merely a current one.
 *
 * `is_current` flags the live vintage of *each* period, so a series with
 * twenty months of history has twenty current rows. Picking the first of them
 * out of an unordered embedded select — which is what this did — puts whichever
 * row PostgREST happened to return first on a board paper, and for `US M2`
 * that is one of twenty-one months. The order has to be asked for, and the
 * newest taken.
 */
async function readOnchain(
  adapter: ClientAdapterContext,
  refs: string[],
): Promise<Map<string, ObservationRow>> {
  const out = new Map<string, ObservationRow>();
  if (refs.length === 0) return out;

  const { data } = await adapter.client
    .from('onchain_indicators')
    .select(
      'key, name, short_label, unit, decimals, provider, onchain_observations(value, observed_at)',
    )
    .in('key', refs)
    .eq('onchain_observations.is_current', true)
    .order('observed_at', { referencedTable: 'onchain_observations', ascending: false })
    .limit(1, { referencedTable: 'onchain_observations' });

  for (const row of data ?? []) {
    const observations = (row.onchain_observations ?? []) as Array<{
      value: number | null;
      observed_at: string | null;
    }>;
    const current = observations.at(0);
    if (!current || current.value === null || !row.key) continue;

    out.set(row.key, {
      value: current.value,
      at: current.observed_at,
      decimals: row.decimals,
      unit: row.unit,
      provider: row.provider,
      label: row.short_label ?? row.name,
    });
  }

  return out;
}

/**
 * Same rule as `readOnchain`, keyed by the unified macro metric key.
 *
 * The slug is computed from `short_label`, so no `.in()` can express it and the
 * match happens here. The catalogue is twelve rows.
 */
async function readMacro(
  adapter: ClientAdapterContext,
  refs: string[],
): Promise<Map<string, ObservationRow>> {
  const out = new Map<string, ObservationRow>();
  if (refs.length === 0) return out;

  const wanted = new Set(refs);
  const { data } = await adapter.client
    .from('economic_indicators')
    .select(
      'short_label, name, unit, decimals, provider, indicator_observations(value, period_date)',
    )
    .eq('is_active', true)
    .eq('indicator_observations.is_current', true)
    .order('period_date', { referencedTable: 'indicator_observations', ascending: false })
    .limit(1, { referencedTable: 'indicator_observations' });

  for (const row of data ?? []) {
    const key = macroMetricKey(row.short_label);
    if (!wanted.has(key)) continue;

    const observations = (row.indicator_observations ?? []) as Array<{
      value: number | null;
      period_date: string | null;
    }>;
    const current = observations.at(0);
    if (!current || current.value === null) continue;

    out.set(key, {
      value: current.value,
      at: current.period_date,
      decimals: row.decimals,
      unit: row.unit,
      provider: row.provider,
      label: row.short_label ?? row.name,
    });
  }

  return out;
}

type TrendColumn = Exclude<
  keyof Database['public']['Views']['v_btc_trend']['Row'],
  'observed_at'
>;

/**
 * The newest day of `v_btc_trend`, for the columns asked for.
 *
 * Only the newest day: a column that is null there (too little history for its
 * window) is a series not answering today, not a reason to serve an older
 * value as if it were current.
 */
async function readTrend(
  adapter: ClientAdapterContext,
  refs: string[],
): Promise<Map<string, ObservationRow>> {
  const out = new Map<string, ObservationRow>();
  if (refs.length === 0) return out;

  const { data } = await adapter.client
    .from('v_btc_trend')
    .select('*')
    .order('observed_at', { ascending: false })
    .limit(1);

  const latest = data?.at(0);
  if (!latest) return out;

  for (const ref of refs) {
    if (!(ref in latest) || ref === 'observed_at') continue;
    out.set(ref, {
      value: latest[ref as TrendColumn],
      at: latest.observed_at,
      decimals: null,
      unit: null,
      provider: null,
      label: null,
    });
  }

  return out;
}

/**
 * Resolves fact keys to facts, and everything else to stated absences.
 *
 * Never throws on an unknown key and never silently drops one. A template
 * asking for a fact that is not available gets an `AbsentFact` back and renders
 * "not available as at this date", because absence is a fact — the same rule
 * the register and the signals feed already run on.
 */
export async function resolveFacts(
  adapter: ClientAdapterContext,
  ctx: ReadContext,
  keys: string[],
): Promise<ResolvedFacts> {
  await requireDisclosure(adapter);

  const resolvedAt = ctx.asOf.toISOString();
  // An empty request means "everything servable", which is what the conformance
  // suite leans on to check every fact's value type without knowing the keys.
  const wanted = keys.length > 0 ? [...new Set(keys)] : [...KNOWN_FACT_KEYS];

  const known = wanted.filter((key) => key in FACT_SOURCES);
  const unknown = wanted.filter((key) => !(key in FACT_SOURCES));

  const onchainRefs = known
    .filter((key) => FACT_SOURCES[key]!.kind === 'onchain')
    .map((key) => FACT_SOURCES[key]!.ref);
  const macroRefs = known
    .filter((key) => FACT_SOURCES[key]!.kind === 'macro')
    .map((key) => FACT_SOURCES[key]!.ref);
  const trendRefs = known
    .filter((key) => FACT_SOURCES[key]!.kind === 'trend')
    .map((key) => FACT_SOURCES[key]!.ref);

  const [onchain, macro, trend] = await Promise.all([
    readOnchain(adapter, onchainRefs),
    readMacro(adapter, macroRefs),
    readTrend(adapter, trendRefs),
  ]);
  const bySource = { onchain, macro, trend };

  const facts: Fact[] = [];
  const absent: AbsentFact[] = unknown.map((key) => ({
    key,
    // No label to give: the key is not in the registry, so nothing is known
    // about it beyond what was asked for.
    label: key,
    reason: 'not_cleared' as const,
    asAt: resolvedAt,
  }));

  for (const key of known) {
    const source = FACT_SOURCES[key]!;
    const row = bySource[source.kind].get(source.ref);

    if (!row || row.at === null || row.value === null) {
      absent.push({
        key,
        label: source.label,
        // The key is known and the series is not answering. That is a different
        // absence from an uncleared key and the pack says so.
        reason: row ? 'no_data' : 'source_unavailable',
        asAt: resolvedAt,
      });
      continue;
    }

    const unit = row.unit ?? source.unit ?? null;
    facts.push({
      key,
      label: source.label,
      value: format(row.value, row.decimals ?? source.decimals ?? null, unit),
      // A percentage already carries its sign in `value`, and every renderer
      // appends `unit` after the value, so passing it on as well printed
      // "3.85% percent" on every pack.
      unit: isPercent(unit) ? undefined : (unit ?? undefined),
      asAt: row.at,
      sourceName: row.provider ?? 'Bitcoin Treasury Solutions',
      basis: source.basis,
      complianceClass: source.complianceClass,
      expectedCadenceDays: source.expectedCadenceDays,
    });
  }

  return { facts, absent, resolvedAt };
}
