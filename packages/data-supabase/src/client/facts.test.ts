import { describe, expect, it } from 'vitest';
import { macroMetricKey } from '@platform/shared';
import type { Principal, ReadContext } from '@platform/data';
import { createFakeSupabase, type FakeSupabaseClient } from '../../test/mocks/supabase';
import { createClientAdapterContext, type ClientSupabaseClient } from './context';
import { FACT_SOURCES, resolveFacts } from './facts';

/**
 * Fact resolution, against rows shaped like the live tables.
 *
 * Every registry ref used to be checked only through the conformance fake,
 * whose macro rows carried a `provider_series_code` invented to match the
 * registry. Nothing compared the registry against what the database actually
 * holds, so two refs that match no column in any table looked fine for as long
 * as they existed.
 */

const principal: Extract<Principal, { kind: 'client' }> = {
  kind: 'client',
  userId: 'client-user-1',
  accountId: 'account-1',
};

const readContext: ReadContext = { asOf: new Date('2026-09-20T00:00:00Z') };

/** The live `economic_indicators` catalogue, by short_label and unit. */
const LIVE_MACRO_LABELS = [
  'AU Broad Money',
  'DXY',
  'Fed Funds',
  'Gold',
  'RBA Cash Rate',
  'S&P 500',
  'US 10Y',
  'US CPI',
  'US M2',
  'US Mfg Activity',
  // Seeded, not yet polled.
  'AU CPI',
  'AU Bus. Confidence',
];

/**
 * The live `onchain_indicators` keys that hold stored observations (derivation
 * not `derived`). A derived indicator such as `realized_vol_30d` has a catalogue
 * row and no observations, so an `onchain` fact pointed at one would never
 * resolve either.
 */
const LIVE_STORED_ONCHAIN_KEYS = [
  'active_addresses',
  'block_height',
  'btc_price_aud',
  'btc_price_usd',
  'difficulty',
  'etf_net_assets',
  'etf_net_flow',
  'fear_greed',
  'hash_rate',
  'miner_fees_total',
  'miner_revenue_total',
  'next_difficulty_adjustment',
  'pool_concentration_top',
  'realised_cap',
  'supply',
];

/** The `v_btc_trend` columns, as 20261220200000 leaves the view. */
const LIVE_TREND_COLUMNS = [
  'close',
  'ma_50d',
  'ma_200d',
  'ma_200w',
  'mayer_multiple',
  'ma_cross_spread_pct',
  'above_200d',
  'realized_vol_30d',
  'rsi_14',
  'drawdown_pct',
  'realized_vol_90d',
];

/** The newest day of `v_btc_trend`, as the view returns it. */
const TREND_ROWS = [
  {
    observed_at: '2026-09-18',
    close: 116210.4,
    realized_vol_30d: 38.412,
    realized_vol_90d: 41.268,
  },
];

const MACRO_ROWS = [
  {
    short_label: 'RBA Cash Rate',
    name: 'RBA Cash Rate Target',
    unit: 'percent',
    decimals: 2,
    provider: 'rba',
    indicator_observations: [{ value: 3.85, period_date: '2026-08-01' }],
  },
  {
    short_label: 'US M2',
    name: 'US M2 Money Supply',
    unit: 'usd_billion',
    decimals: 1,
    provider: 'fred',
    indicator_observations: [{ value: 22014.3, period_date: '2026-07-01' }],
  },
];

const ONCHAIN_ROWS = [
  {
    key: 'btc_price_aud',
    name: 'Bitcoin price (AUD)',
    short_label: 'BTC/AUD',
    unit: 'aud',
    decimals: 0,
    provider: 'coinmetrics',
    onchain_observations: [{ value: 168342.5, observed_at: '2026-09-10' }],
  },
];

function adapterFor(client: FakeSupabaseClient) {
  return createClientAdapterContext(
    client as unknown as ClientSupabaseClient,
    principal,
  );
}

function seed(client: FakeSupabaseClient): void {
  client.__setResponse('compliance_documents', { data: { version: '2.1' }, error: null });
  client.__setResponse('client_disclosures', { data: { id: 'ack-1' }, error: null });
  client.__setResponse('onchain_indicators', { data: ONCHAIN_ROWS, error: null });
  client.__setResponse('economic_indicators', { data: MACRO_ROWS, error: null });
  client.__setResponse('v_btc_trend', { data: TREND_ROWS, error: null });
}

describe('the fact registry', () => {
  it('names a macro series that exists in the live catalogue', () => {
    const live = new Set(LIVE_MACRO_LABELS.map(macroMetricKey));

    const macroRefs = Object.entries(FACT_SOURCES)
      .filter(([, source]) => source.kind === 'macro')
      .map(([key, source]) => [key, source.ref] as const);

    expect(macroRefs.length).toBeGreaterThan(0);
    for (const [key, ref] of macroRefs) {
      expect(
        live,
        `${key} points at "${ref}", which is not a metric key any economic_indicators `
          + 'row produces. AU_CASH_RATE and AU_CPI_ANNUAL were exactly this.',
      ).toContain(ref);
    }
  });

  it('names an onchain series that stores observations', () => {
    const live = new Set(LIVE_STORED_ONCHAIN_KEYS);

    for (const [key, source] of Object.entries(FACT_SOURCES)) {
      if (source.kind !== 'onchain') continue;
      expect(
        live,
        `${key} points at "${source.ref}", which is not an onchain indicator with stored `
          + 'observations. realised_vol_90d was exactly this.',
      ).toContain(source.ref);
    }
  });

  it('names a trend fact by a column v_btc_trend has, with its unit and decimals', () => {
    for (const [key, source] of Object.entries(FACT_SOURCES)) {
      if (source.kind !== 'trend') continue;
      expect(LIVE_TREND_COLUMNS, `${key} is not a v_btc_trend column`).toContain(source.ref);
      // The view carries no unit or decimals, so the registry has to.
      expect(source.unit, `${key} has no unit`).toBeDefined();
      expect(source.decimals, `${key} has no decimals`).toBeDefined();
    }
  });

  it('writes every macro ref in the platform namespace', () => {
    for (const [key, source] of Object.entries(FACT_SOURCES)) {
      if (source.kind !== 'macro') continue;
      expect(source.ref, `${key} is not a macro metric key`).toMatch(/^macro:/);
    }
  });
});

describe('resolveFacts', () => {
  it('resolves a macro fact whose indicator has no provider_series_code', async () => {
    const client = createFakeSupabase();
    seed(client);

    const { facts, absent } = await resolveFacts(adapterFor(client), readContext, [
      'au_cash_rate',
    ]);

    // The RBA cash rate carries provider_table_ref 'F1.1' and a NULL series
    // code, which is why keying on that column could never have found it.
    expect(absent).toEqual([]);
    expect(facts).toHaveLength(1);
    expect(facts[0]).toMatchObject({
      key: 'au_cash_rate',
      label: 'RBA cash rate target',
      value: '3.85%',
      asAt: '2026-08-01',
    });
  });

  it('appends the percent sign on the spelling the tables actually use', async () => {
    const client = createFakeSupabase();
    seed(client);

    const { facts } = await resolveFacts(adapterFor(client), readContext, ['au_cash_rate']);

    // Live rows spell it `percent`; `'%'` appears in neither indicator table,
    // so the old check matched nothing and eight active series lost their sign.
    expect(facts[0]!.value).toBe('3.85%');
  });

  it('does not pass a percentage unit on after putting the sign in the value', async () => {
    const client = createFakeSupabase();
    seed(client);

    const { facts } = await resolveFacts(adapterFor(client), readContext, ['au_cash_rate']);

    // The pack renders `${value} ${unit}`, so a unit here printed "3.85% percent".
    expect(facts[0]!.unit).toBeUndefined();
  });

  it('leaves a non-percentage unit off the value', async () => {
    const client = createFakeSupabase();
    seed(client);

    const { facts } = await resolveFacts(adapterFor(client), readContext, ['btc_spot_aud']);

    expect(facts[0]!.value).toBe('168,343');
  });

  it('asks for the latest current vintage rather than any current one', async () => {
    const client = createFakeSupabase();
    seed(client);

    await resolveFacts(adapterFor(client), readContext, ['au_cash_rate', 'btc_spot_aud']);

    const [macro] = client.__buildersFor('economic_indicators');
    const [onchain] = client.__buildersFor('onchain_indicators');

    // is_current flags the live vintage of *each* period, so a series with
    // twenty months of history has twenty current rows. Taking the first of an
    // unordered embed put an arbitrary month on a board paper.
    expect(macro.eq).toHaveBeenCalledWith('indicator_observations.is_current', true);
    expect(macro.order).toHaveBeenCalledWith('period_date', {
      referencedTable: 'indicator_observations',
      ascending: false,
    });
    expect(macro.limit).toHaveBeenCalledWith(1, {
      referencedTable: 'indicator_observations',
    });
    expect(onchain.order).toHaveBeenCalledWith('observed_at', {
      referencedTable: 'onchain_observations',
      ascending: false,
    });
  });

  it('states an absence for a registered series the catalogue is not serving', async () => {
    const client = createFakeSupabase();
    seed(client);

    const { facts, absent } = await resolveFacts(adapterFor(client), readContext, [
      'au_cpi_annual',
    ]);

    // AU CPI is seeded inactive with no observations — the ABS adapter does not
    // exist — so this is the honest answer, and a different one from the
    // `not_cleared` that an unknown key gets.
    expect(facts).toEqual([]);
    expect(absent).toEqual([
      expect.objectContaining({ key: 'au_cpi_annual', reason: 'source_unavailable' }),
    ]);
  });

  it('resolves 90-day realised volatility from v_btc_trend', async () => {
    const client = createFakeSupabase();
    seed(client);

    const { facts, absent } = await resolveFacts(adapterFor(client), readContext, [
      'btc_realised_vol_90d',
    ]);

    expect(absent).toEqual([]);
    expect(facts).toEqual([
      expect.objectContaining({
        key: 'btc_realised_vol_90d',
        label: 'Realised volatility, 90 day',
        value: '41.3%',
        asAt: '2026-09-18',
        basis: 'derived',
        sourceName: 'Bitcoin Treasury Solutions',
      }),
    ]);

    // The sign is in the value, so no unit follows it.
    expect(facts[0]!.unit).toBeUndefined();

    const [trend] = client.__buildersFor('v_btc_trend');
    expect(trend!.order).toHaveBeenCalledWith('observed_at', { ascending: false });
    expect(trend!.limit).toHaveBeenCalledWith(1);
    // Not looked up as an indicator, where it never existed.
    expect(client.__buildersFor('onchain_indicators')).toHaveLength(0);
  });

  it('states no data when the newest day has too little history for the window', async () => {
    const client = createFakeSupabase();
    seed(client);
    client.__setResponse('v_btc_trend', {
      data: [{ observed_at: '2026-09-18', close: 116210.4, realized_vol_90d: null }],
      error: null,
    });

    const { facts, absent } = await resolveFacts(adapterFor(client), readContext, [
      'btc_realised_vol_90d',
    ]);

    // An older day's figure is not served as today's.
    expect(facts).toEqual([]);
    expect(absent).toEqual([
      expect.objectContaining({ key: 'btc_realised_vol_90d', reason: 'no_data' }),
    ]);
  });

  it('states the source unavailable when the view returns nothing', async () => {
    const client = createFakeSupabase();
    seed(client);
    client.__setResponse('v_btc_trend', { data: [], error: null });

    const { absent } = await resolveFacts(adapterFor(client), readContext, [
      'btc_realised_vol_90d',
    ]);

    expect(absent).toEqual([
      expect.objectContaining({ key: 'btc_realised_vol_90d', reason: 'source_unavailable' }),
    ]);
  });
});
