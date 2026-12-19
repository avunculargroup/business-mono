import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { parseSummaryHistory, sosovalueAdapter } from './sosovalue.js';
import type { OnchainIndicatorConfig } from '../types.js';

const flowConfig: OnchainIndicatorConfig = {
  key: 'etf_net_flow',
  provider: 'sosovalue',
  providerMetricCode: 'us-btc-spot.totalNetInflow',
  unit: 'usd_million',
};

const assetsConfig: OnchainIndicatorConfig = {
  key: 'etf_net_assets',
  provider: 'sosovalue',
  providerMetricCode: 'us-btc-spot.totalNetAssets',
  unit: 'usd_billion',
};

const fixture = JSON.parse(
  readFileSync(new URL('./__fixtures__/sosovalue-summary-history.json', import.meta.url), 'utf8'),
) as unknown;

describe('parseSummaryHistory', () => {
  it('reads both metrics off each trading day, scaled to their units, oldest→newest', () => {
    const res = parseSummaryHistory(fixture, [flowConfig, assetsConfig]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.observations.map((o) => [o.observedAt, o.key, o.value])).toEqual([
      ['2026-12-11', 'etf_net_assets', 123.41],
      ['2026-12-11', 'etf_net_flow', 98.85],
      ['2026-12-12', 'etf_net_assets', 121.88],
      ['2026-12-12', 'etf_net_flow', -196.54],
    ]);
  });

  it('only emits the indicators it was asked for', () => {
    const res = parseSummaryHistory(fixture, [flowConfig]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.observations.every((o) => o.key === 'etf_net_flow')).toBe(true);
    expect(res.observations).toHaveLength(2);
  });

  it('treats a day with no figure as absent, NOT a zero', () => {
    const res = parseSummaryHistory(
      { code: 0, data: [{ date: '2026-12-12', total_net_inflow: '', total_net_assets: 121880000000 }] },
      [flowConfig, assetsConfig],
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.observations.map((o) => o.key)).toEqual(['etf_net_assets']);
  });

  it('accepts a bare array (no envelope)', () => {
    const res = parseSummaryHistory([{ date: '2026-12-11', total_net_inflow: 98850000 }], [flowConfig]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.observations).toHaveLength(1);
  });

  it('surfaces a non-zero envelope code as an error, never as data', () => {
    const res = parseSummaryHistory({ code: 400101, message: 'Invalid API Key', data: null }, [flowConfig]);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.kind).toBe('transport');
    expect(res.error.message).toContain('Invalid API Key');
  });

  it('surfaces an error envelope with no data field as an error', () => {
    const res = parseSummaryHistory({ code: 400301, message: 'Insufficient permissions', details: {} }, [flowConfig]);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.message).toContain('Insufficient permissions');
  });

  it('parse error (with the body attached) when data is not an array', () => {
    const res = parseSummaryHistory({ code: 0, data: { oops: true } }, [flowConfig]);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.kind).toBe('parse');
    expect(res.error.message).toContain('expected an array');
  });

  it('parse error when a row carries no usable date', () => {
    const res = parseSummaryHistory({ data: [{ total_net_inflow: 98850000 }] }, [flowConfig]);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.message).toContain('date');
  });

  it('parse error when rows carry none of the fields it reads', () => {
    const res = parseSummaryHistory({ data: [{ date: '2026-12-11', netFlow: 1 }] }, [flowConfig, assetsConfig]);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.kind).toBe('parse');
    expect(res.error.message).toContain('total_net_inflow');
  });
});

describe('sosovalueAdapter.fetchLatest', () => {
  beforeEach(() => {
    process.env['SOSOVALUE_API_KEY'] = 'test-key';
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env['SOSOVALUE_API_KEY'];
  });

  function stubFetch(status: number, body: unknown) {
    const fetchMock = vi.fn(async (input: URL | string, init?: RequestInit) => {
      const url = new URL(String(input));
      expect(url.origin + url.pathname).toBe('https://openapi.sosovalue.com/openapi/v1/etfs/summary-history');
      expect(url.searchParams.get('symbol')).toBe('BTC');
      expect(url.searchParams.get('country_code')).toBe('US');
      expect(init?.method).toBe('GET');
      expect((init?.headers as Record<string, string>)['x-soso-api-key']).toBe('test-key');
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('makes one call and returns both series', async () => {
    const fetchMock = stubFetch(200, fixture);
    const res = await sosovalueAdapter.fetchLatest([flowConfig, assetsConfig]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(new Set(res.observations.map((o) => o.key))).toEqual(new Set(['etf_net_flow', 'etf_net_assets']));
  });

  it('puts the API error body in the message on an HTTP error', async () => {
    stubFetch(403, { code: 400301, message: 'Insufficient permissions' });
    const res = await sosovalueAdapter.fetchLatest([flowConfig]);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.kind).toBe('transport');
    expect(res.error.message).toContain('HTTP 403');
    expect(res.error.message).toContain('Insufficient permissions');
  });

  it('maps HTTP 429 to rate_limit', async () => {
    stubFetch(429, 'slow down');
    const res = await sosovalueAdapter.fetchLatest([flowConfig, assetsConfig]);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.kind).toBe('rate_limit');
  });

  it('fails (not silently) when SOSOVALUE_API_KEY is not set', async () => {
    delete process.env['SOSOVALUE_API_KEY'];
    const res = await sosovalueAdapter.fetchLatest([flowConfig]);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.message).toContain('SOSOVALUE_API_KEY');
  });

  it('fails when called with no ETF indicators', async () => {
    const res = await sosovalueAdapter.fetchLatest([]);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.kind).toBe('not_found');
  });
});
