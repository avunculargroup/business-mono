import { beforeEach, describe, expect, it } from 'vitest';
import { testReadContext } from '@platform/data/testing';
import type { Principal } from '@platform/data';
import { createFakeSupabase, type FakeSupabaseClient } from '../../test/mocks/supabase';
import { createSupabaseRepositories } from '../bundle';
import type { PlatformSupabaseClient } from '../adapterContext';

const principal: Principal = { kind: 'team', userId: 'director-1' };
const ctx = testReadContext();

let client: FakeSupabaseClient;

function indicators() {
  return createSupabaseRepositories(client as unknown as PlatformSupabaseClient, principal)
    .indicators;
}

const macroRow = {
  indicator_id: 'i1',
  name: 'CPI',
  short_label: 'CPI',
  category: 'inflation',
  region: 'AU',
  unit: '%',
  decimals: 1,
  period_date: '2026-06-30',
  period_granularity: 'quarterly',
  released_at: '2026-07-30',
  days_since_release: 3,
  expected_next_release: '2026-10-29',
  typical_release_gap_days: 91,
  current_value: 3.2,
  prior_value: 3.6,
  change_since_prior: -0.4,
  pct_change_since_prior: -11.1,
  year_ago_period: '2025-06-30',
  year_ago_value: 4.1,
  yoy_change: -0.9,
  yoy_pct_change: -21.9,
  is_revision: false,
  superseded_value: null,
};

const onchainRow = {
  key: 'hash_rate',
  name: 'Hash rate',
  short_label: 'Hash',
  metric_group: 'network',
  unit: 'EH/s',
  decimals: 0,
  observed_at: '2026-07-18',
  days_since_observed: 1,
  value: 720,
  change_since_prior: -62,
  pct_change_since_prior: -7.9,
  signal: 'capitulation',
};

beforeEach(() => {
  client = createFakeSupabase();
  client.__setResponse('v_indicator_latest', { data: [macroRow], error: null });
  client.__setResponse('v_indicator_sparkline', {
    data: [
      {
        indicator_id: 'i1',
        short_label: 'CPI',
        period_date: ['2026-03-31'],
        released_at: ['2026-04-30'],
        value: [3.6],
      },
    ],
    error: null,
  });
  client.__setResponse('v_onchain_dashboard', { data: [onchainRow], error: null });
  client.__setResponse('v_onchain_sparkline', {
    data: [
      {
        indicator_id: 'i9',
        key: 'hash_rate',
        short_label: 'Hash',
        observed_at: ['2026-07-17'],
        value: [782],
      },
    ],
    error: null,
  });
});

describe('getDashboard', () => {
  it('camel-cases every column of the macro view', async () => {
    const { macroLatest } = await indicators().getDashboard(ctx);

    expect(macroLatest[0]).toEqual({
      indicatorId: 'i1',
      name: 'CPI',
      shortLabel: 'CPI',
      category: 'inflation',
      region: 'AU',
      unit: '%',
      decimals: 1,
      periodDate: '2026-06-30',
      periodGranularity: 'quarterly',
      releasedAt: '2026-07-30',
      daysSinceRelease: 3,
      expectedNextRelease: '2026-10-29',
      typicalReleaseGapDays: 91,
      currentValue: 3.2,
      priorValue: 3.6,
      changeSincePrior: -0.4,
      pctChangeSincePrior: -11.1,
      yearAgoPeriod: '2025-06-30',
      yearAgoValue: 4.1,
      yoyChange: -0.9,
      yoyPctChange: -21.9,
      isRevision: false,
      supersededValue: null,
    });
  });

  it('returns deltas as signed numbers and nothing more', async () => {
    // The compliance rule this surface exists to hold: no direction, no colour,
    // no sentiment in the data layer. Colour tells a reader which way is good,
    // and "green up, red down" is that conclusion. Turning a sign into an
    // arrow is presentation and stays in lib/indicators/format.ts.
    const { macroLatest, onchainLatest } = await indicators().getDashboard(ctx);

    expect(macroLatest[0].changeSincePrior).toBe(-0.4);
    for (const forbidden of ['direction', 'kind', 'colour', 'color', 'sentiment', 'trend']) {
      expect(macroLatest[0]).not.toHaveProperty(forbidden);
      expect(onchainLatest[0]).not.toHaveProperty(forbidden);
    }
  });

  it('carries the on-chain signal through as a bare state', async () => {
    // `signal` says what the relationship is, never what to do about it, so it
    // travels as the stored string rather than as anything interpreted.
    const { onchainLatest } = await indicators().getDashboard(ctx);

    expect(onchainLatest[0]).toMatchObject({
      key: 'hash_rate',
      metricGroup: 'network',
      observedAt: '2026-07-18',
      changeSincePrior: -62,
      signal: 'capitulation',
    });
  });

  it('camel-cases both series', async () => {
    const { macroSeries, onchainSeries } = await indicators().getDashboard(ctx);

    expect(macroSeries[0]).toEqual({
      indicatorId: 'i1',
      shortLabel: 'CPI',
      periodDate: '2026-03-31',
      releasedAt: '2026-04-30',
      value: 3.6,
    });
    expect(onchainSeries[0]).toEqual({
      indicatorId: 'i9',
      key: 'hash_rate',
      shortLabel: 'Hash',
      observedAt: '2026-07-17',
      value: 782,
    });
  });

  it('flattens each sparkline row into points, oldest first', async () => {
    client.__setResponse('v_onchain_sparkline', {
      data: [
        {
          indicator_id: 'i9',
          key: 'hash_rate',
          short_label: 'Hash',
          observed_at: ['2026-07-15', '2026-07-16', '2026-07-17'],
          value: [700, 760, 782],
        },
        {
          indicator_id: 'i10',
          key: 'block_height',
          short_label: 'Height',
          observed_at: ['2026-07-17'],
          value: [905000],
        },
      ],
      error: null,
    });
    client.__setResponse('v_indicator_sparkline', {
      data: [
        {
          indicator_id: 'i1',
          short_label: 'CPI',
          period_date: ['2025-12-31', '2026-03-31'],
          released_at: ['2026-01-28', '2026-04-30'],
          value: [3.8, 3.6],
        },
      ],
      error: null,
    });

    const { macroSeries, onchainSeries } = await indicators().getDashboard(ctx);

    expect(onchainSeries.map((p) => [p.key, p.observedAt, p.value])).toEqual([
      ['hash_rate', '2026-07-15', 700],
      ['hash_rate', '2026-07-16', 760],
      ['hash_rate', '2026-07-17', 782],
      ['block_height', '2026-07-17', 905000],
    ]);
    expect(macroSeries).toEqual([
      { indicatorId: 'i1', shortLabel: 'CPI', periodDate: '2025-12-31', releasedAt: '2026-01-28', value: 3.8 },
      { indicatorId: 'i1', shortLabel: 'CPI', periodDate: '2026-03-31', releasedAt: '2026-04-30', value: 3.6 },
    ]);
  });

  it('yields no points for a key with an empty series', async () => {
    client.__setResponse('v_onchain_sparkline', {
      data: [
        { indicator_id: 'i9', key: 'hash_rate', short_label: 'Hash', observed_at: [], value: [] },
        { indicator_id: 'i11', key: 'supply', short_label: 'Supply', observed_at: null, value: null },
      ],
      error: null,
    });

    const { onchainSeries } = await indicators().getDashboard(ctx);

    expect(onchainSeries).toEqual([]);
  });

  it('never reads the flat series views the row cap truncates', async () => {
    // v_onchain_series runs to ~11k rows; PostgREST returns the first 1,000,
    // all of them `supply`. Reading it here is what blanked the sparklines.
    await indicators().getDashboard(ctx);

    expect(client.__buildersFor('v_onchain_series')).toHaveLength(0);
    expect(client.__buildersFor('v_indicator_series')).toHaveLength(0);
  });

  it('reads the four views in one pass', async () => {
    await indicators().getDashboard(ctx);

    for (const view of [
      'v_indicator_latest',
      'v_indicator_sparkline',
      'v_onchain_dashboard',
      'v_onchain_sparkline',
    ]) {
      expect(client.__buildersFor(view)).toHaveLength(1);
    }
  });

  it.each(['v_onchain_sparkline', 'v_indicator_sparkline'])(
    'throws when %s fails',
    async (view) => {
      client.__setResponse(view, { data: null, error: { message: 'series down' } });

      await expect(indicators().getDashboard(ctx)).rejects.toMatchObject({
        message: 'series down',
      });
    },
  );

  it('throws when any one of the four fails', async () => {
    // A dashboard missing its on-chain block silently would read as "nothing
    // happened on chain", which is a different claim from "we could not load it".
    client.__setResponse('v_onchain_dashboard', { data: null, error: { message: 'boom' } });

    await expect(indicators().getDashboard(ctx)).rejects.toMatchObject({ message: 'boom' });
  });

  it('reads empty views as empty blocks', async () => {
    for (const view of [
      'v_indicator_latest',
      'v_indicator_sparkline',
      'v_onchain_dashboard',
      'v_onchain_sparkline',
    ]) {
      client.__setResponse(view, { data: [], error: null });
    }

    expect(await indicators().getDashboard(ctx)).toEqual({
      macroLatest: [],
      macroSeries: [],
      onchainLatest: [],
      onchainSeries: [],
    });
  });
});
