/**
 * SoSoValue adapter — US Bitcoin ETF flows and assets, off SoSoValue's current
 * OpenAPI (v1):
 *
 *   GET https://openapi.sosovalue.com/openapi/v1/etfs/summary-history
 *       ?symbol=BTC&country_code=US&limit=300
 *
 * with header x-soso-api-key. Needs SOSOVALUE_API_KEY set (Railway), same
 * pattern as BGEOMETRICS_API_KEY.
 *
 * One call carries both metrics: an array of trading days, newest first, each
 * with `total_net_inflow` (→ etf_net_flow) and `total_net_assets`
 * (→ etf_net_assets), raw USD, numbers possibly as strings. Non-trading days
 * are not in the array. Backfill and steady polls are the same call — the
 * last 300 sessions — and runOnchainPoll's per-day supersession dedupes.
 *
 * HISTORY: this adapter first targeted the legacy v2 API
 * (POST api.sosovalue.xyz/openapi/v2/etf/historicalInflowChart and
 * currentEtfDataMetrics). Keys issued for the current API get HTTP 403 there
 * ("current key has no access to this endpoint"), so the feed never landed.
 *
 * UNITS: the API reports raw USD; the registry stores flows in USD millions and
 * assets in USD billions (the scale both the source and every write-up quote,
 * and what keeps the report's plain toLocaleString output readable). Scaling is
 * driven by the indicator's `unit` — the contract's normalisation seam, same
 * role hash rate's H/s → EH/s conversion plays in the mempool adapter.
 *
 * RESPONSE SHAPE taken from SoSoValue's published docs, not from a live call —
 * no third-party network egress from the environment this was written in. The
 * parser fails loudly, raw body attached, on anything else, and an HTTP error
 * carries the start of the response body, so a mismatch shows in
 * agent_activity on the first live poll instead of silently storing garbage.
 *
 * See docs/features/onchain-indicators/adapter-contract.md.
 */

import type {
  AdapterError,
  AdapterResult,
  OnchainAdapter,
  OnchainIndicatorConfig,
  RawObservation,
} from '../types.js';
import { utcDate } from '../types.js';
import { createLogger } from '../../logger.js';

const log = createLogger('sosovalue-adapter');

const SUMMARY_HISTORY_URL = 'https://openapi.sosovalue.com/openapi/v1/etfs/summary-history';
/** The endpoint's maximum page size: about 14 months of trading days. */
const HISTORY_LIMIT = 300;

export const FLOW_KEY = 'etf_net_flow';
export const ASSETS_KEY = 'etf_net_assets';

/** Raw USD → the unit the indicator is stored in. */
function scaleFor(unit: string): number {
  if (unit === 'usd_million') return 1e6;
  if (unit === 'usd_billion') return 1e9;
  return 1;
}

/** Unwrap the `{ code, message, data }` envelope. A non-zero code is an
 *  API-level failure (bad key, bad parameter), with or without a `data` field,
 *  so it must not be read as data. Payloads that are already bare data pass
 *  through. */
function unwrap(payload: unknown, endpoint: string): { ok: true; data: unknown } | { ok: false; error: AdapterError } {
  if (payload == null || typeof payload !== 'object') {
    return { ok: false, error: { kind: 'parse', message: `sosovalue ${endpoint}: expected an object, got: ${JSON.stringify(payload).slice(0, 300)}` } };
  }
  if (Array.isArray(payload)) return { ok: true, data: payload };
  const env = payload as { code?: unknown; data?: unknown; msg?: unknown; message?: unknown };
  if (env.code != null && String(env.code) !== '0') {
    const msg = typeof env.msg === 'string' ? env.msg : typeof env.message === 'string' ? env.message : 'no message';
    return { ok: false, error: { kind: 'transport', message: `sosovalue ${endpoint}: API code ${String(env.code)} — ${msg}` } };
  }
  if (!('data' in env)) return { ok: true, data: payload };
  return { ok: true, data: env.data };
}

/** A number that may arrive as a numeric string. Returns null when absent. */
function num(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number.parseFloat(String(v));
  return Number.isNaN(n) ? null : n;
}

/** First present key from a row, by preference order. */
function pick(row: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) if (row[k] != null && row[k] !== '') return row[k];
  return null;
}

const DATE_KEYS = ['date', 'd'];

/** 'YYYY-MM-DD' off a date field that may be a date string or an epoch ms number. */
function parseDay(v: unknown): string | null {
  if (typeof v === 'number') return utcDate(new Date(v));
  if (typeof v !== 'string' || !v) return null;
  const iso = v.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : utcDate(d);
}

const FIELD_FOR: Record<string, string[]> = {
  [FLOW_KEY]: ['total_net_inflow', 'totalNetInflow'],
  [ASSETS_KEY]: ['total_net_assets', 'totalNetAssets'],
};

/** Pure parse step — exported for fixture tests (no network). One observation
 *  per trading day for each requested indicator, oldest→newest. A day with no
 *  figure for a metric is absent for that metric, NOT a zero. */
export function parseSummaryHistory(payload: unknown, configs: OnchainIndicatorConfig[]): AdapterResult {
  const unwrapped = unwrap(payload, 'summary-history');
  if (!unwrapped.ok) return unwrapped;

  const rows = unwrapped.data;
  if (!Array.isArray(rows)) {
    return { ok: false, error: { kind: 'parse', message: `sosovalue summary-history: expected an array of trading days, got: ${JSON.stringify(rows).slice(0, 300)}` } };
  }

  const wanted = configs.filter((c) => FIELD_FOR[c.key]);
  const out: RawObservation[] = [];
  for (const raw of rows as Record<string, unknown>[]) {
    if (raw == null || typeof raw !== 'object') {
      return { ok: false, error: { kind: 'parse', message: `sosovalue summary-history: non-object row: ${JSON.stringify(raw).slice(0, 300)}` } };
    }
    const observedAt = parseDay(pick(raw, DATE_KEYS));
    if (!observedAt) {
      return { ok: false, error: { kind: 'parse', message: `sosovalue summary-history: row missing a usable date: ${JSON.stringify(raw).slice(0, 300)}` } };
    }
    for (const config of wanted) {
      const fields = FIELD_FOR[config.key];
      if (!fields) continue;
      const value = num(pick(raw, fields));
      if (value == null) continue;
      out.push({ observedAt, key: config.key, value: value / scaleFor(config.unit), raw });
    }
  }

  // A 200 with rows but none of the fields we read is a shape change, not "no data".
  if (rows.length > 0 && out.length === 0) {
    return { ok: false, error: { kind: 'parse', message: `sosovalue summary-history: no total_net_inflow / total_net_assets in: ${JSON.stringify(rows[0]).slice(0, 300)}` } };
  }

  out.sort((a, b) => a.observedAt.localeCompare(b.observedAt) || a.key.localeCompare(b.key));
  return { ok: true, observations: out };
}

/** GET the US BTC summary history and hand back its JSON body. An HTTP error
 *  carries the start of the response body, which names the API's own error. */
async function getSummaryHistory(apiKey: string): Promise<{ ok: true; payload: unknown } | { ok: false; error: AdapterError }> {
  const url = new URL(SUMMARY_HISTORY_URL);
  url.searchParams.set('symbol', 'BTC');
  url.searchParams.set('country_code', 'US');
  url.searchParams.set('limit', String(HISTORY_LIMIT));

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'GET',
      headers: { accept: 'application/json', 'x-soso-api-key': apiKey },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    return { ok: false, error: { kind: 'transport', message: err instanceof Error ? err.message : String(err) } };
  }
  if (!res.ok) {
    const kind: AdapterError['kind'] = res.status === 429 ? 'rate_limit' : res.status === 404 ? 'not_found' : 'transport';
    let body = '';
    try {
      body = (await res.text()).slice(0, 300);
    } catch {
      // body unreadable — the status alone still says what failed
    }
    return { ok: false, error: { kind, message: `sosovalue summary-history HTTP ${res.status}${body ? `: ${body}` : ''}`, status: res.status } };
  }
  try {
    return { ok: true, payload: await res.json() };
  } catch (err) {
    return { ok: false, error: { kind: 'parse', message: err instanceof Error ? err.message : 'sosovalue summary-history JSON parse failed' } };
  }
}

export const sosovalueAdapter: OnchainAdapter = {
  provider: 'sosovalue',

  async fetchLatest(indicators: OnchainIndicatorConfig[]): Promise<AdapterResult> {
    const configs = indicators.filter((i) => i.key === FLOW_KEY || i.key === ASSETS_KEY);
    if (configs.length === 0) {
      return { ok: false, error: { kind: 'not_found', message: 'sosovalue adapter called with no ETF indicators' } };
    }

    const apiKey = process.env['SOSOVALUE_API_KEY'];
    if (!apiKey) {
      return { ok: false, error: { kind: 'transport', message: 'SOSOVALUE_API_KEY is not set' } };
    }

    const res = await getSummaryHistory(apiKey);
    if (!res.ok) return res;
    const parsed = parseSummaryHistory(res.payload, configs);
    if (!parsed.ok) log.warn({ error: `${parsed.error.kind}: ${parsed.error.message}` }, 'sosovalue parse failure');
    return parsed;
  },
};
