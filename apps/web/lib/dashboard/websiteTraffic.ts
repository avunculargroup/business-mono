/**
 * Public website traffic, from Vercel's Web Analytics API.
 *
 * The site (bitcointreasurysolutions.com.au) is the `bts-public` Vercel project.
 * Every query stays inside 30 days on purpose: on the Hobby plan, aggregate
 * queries only reach back one month, so a longer window would fail rather than
 * return less. That is also why nothing here is stored — the trend the card
 * draws fits inside what Vercel keeps.
 *
 * Env (on the business-mono-web Vercel project, server-side only):
 *   VERCEL_ANALYTICS_TOKEN     A Vercel access token scoped to the team
 *   VERCEL_TEAM_ID             The team that owns the site's project (team_…)
 *   VERCEL_WEBSITE_PROJECT_ID  The site's project id (prj_…) or name
 */

const API = 'https://api.vercel.com/v1/query/web-analytics/visits';
const DAY_MS = 24 * 60 * 60 * 1000;

export interface WebsiteAnalyticsConfig {
  token: string;
  teamId: string;
  projectId: string;
}

export interface VisitCount {
  visitors: number;
  pageviews: number;
}

export interface TopPage {
  path: string;
  visitors: number;
}

export interface WebsiteTraffic {
  /** Last 7 days. */
  week: VisitCount;
  /** The 7 days before that, for the change. */
  priorWeek: VisitCount;
  /** Daily visitors, oldest first, last 30 days. */
  daily: number[];
  /** Most-visited pages in the last 7 days, at most three. */
  topPages: TopPage[];
}

export function websiteConfigFromEnv(env: Readonly<Record<string, string | undefined>> = process.env): WebsiteAnalyticsConfig | null {
  const token = env['VERCEL_ANALYTICS_TOKEN']?.trim();
  const teamId = env['VERCEL_TEAM_ID']?.trim();
  const projectId = env['VERCEL_WEBSITE_PROJECT_ID']?.trim();
  if (!token || !teamId || !projectId) return null;
  return { token, teamId, projectId };
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Parse a `visits/count` payload. Null on malformed data. */
export function parseCount(json: unknown): VisitCount | null {
  const data = (json as { data?: { visitors?: unknown; pageviews?: unknown } } | null)?.data;
  const visitors = num(data?.visitors);
  const pageviews = num(data?.pageviews);
  if (visitors === null || pageviews === null) return null;
  return { visitors, pageviews };
}

/**
 * Daily visitors from a `visits/aggregate?by=day` payload, as a dense series.
 * Vercel leaves out days with no visits, so missing days are filled with 0 —
 * otherwise a quiet week would draw as a flat line between its neighbours.
 */
export function parseDaily(json: unknown, since: Date, days: number): number[] | null {
  const rows = (json as { data?: unknown } | null)?.data;
  if (!Array.isArray(rows)) return null;
  const byDay = new Map<string, number>();
  for (const row of rows as { timestamp?: unknown; visitors?: unknown }[]) {
    const visitors = num(row.visitors);
    if (typeof row.timestamp !== 'string' || visitors === null) continue;
    byDay.set(row.timestamp.slice(0, 10), visitors);
  }
  const start = Date.UTC(since.getUTCFullYear(), since.getUTCMonth(), since.getUTCDate());
  return Array.from({ length: days }, (_, i) => {
    const key = new Date(start + i * DAY_MS).toISOString().slice(0, 10);
    return byDay.get(key) ?? 0;
  });
}

/** Top pages from a `visits/aggregate?by=requestPath` payload, without the "Others" bucket. */
export function parseTopPages(json: unknown, limit = 3): TopPage[] | null {
  const rows = (json as { data?: unknown } | null)?.data;
  if (!Array.isArray(rows)) return null;
  return (rows as { requestPath?: unknown; visitors?: unknown }[])
    .flatMap((row) => {
      const visitors = num(row.visitors);
      if (typeof row.requestPath !== 'string' || row.requestPath === 'Others' || visitors === null) return [];
      return [{ path: row.requestPath || '/', visitors }];
    })
    .sort((a, b) => b.visitors - a.visitors)
    .slice(0, limit);
}

/**
 * Week-on-week change as a chip. Neutral either way: the design rules keep
 * deltas uncoloured, so a quiet week doesn't read as an alarm. Null when there's
 * no prior week to compare with, because "+∞%" says nothing.
 */
export function changeChip(current: number, prior: number): { label: string; color: 'neutral' } | null {
  if (prior <= 0) return null;
  const pct = Math.round(((current - prior) / prior) * 100);
  if (pct === 0) return { label: 'Same as last week', color: 'neutral' };
  return { label: `${pct > 0 ? '+' : ''}${pct}% vs last week`, color: 'neutral' };
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

function logFailure(reason: string): void {
  if (process.env.NODE_ENV !== 'test') {
    console.warn(`[websiteTraffic] unavailable — ${reason}`);
  }
}

async function query(
  cfg: WebsiteAnalyticsConfig,
  endpoint: 'count' | 'aggregate',
  params: Record<string, string>,
  fetchImpl: FetchLike,
): Promise<unknown> {
  const url = new URL(`${API}/${endpoint}`);
  url.searchParams.set('teamId', cfg.teamId);
  url.searchParams.set('projectId', cfg.projectId);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetchImpl(url.toString(), {
      headers: { Authorization: `Bearer ${cfg.token}` },
      signal: controller.signal,
      next: { revalidate: 900 },
    } as RequestInit);
    if (!res.ok) throw new Error(`Vercel HTTP ${res.status} on ${endpoint}`);
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}

/** The four reads the card needs, in parallel. Null (and a logged reason) on any failure. */
export async function getWebsiteTraffic(
  cfg: WebsiteAnalyticsConfig | null = websiteConfigFromEnv(),
  now: Date = new Date(),
  fetchImpl: FetchLike = fetch,
): Promise<WebsiteTraffic | null> {
  if (!cfg) return null;
  const iso = (ms: number) => new Date(ms).toISOString();
  const t = now.getTime();
  const days = 30;
  const dailySince = new Date(t - (days - 1) * DAY_MS);

  try {
    const [week, priorWeek, daily, top] = await Promise.all([
      query(cfg, 'count', { since: iso(t - 7 * DAY_MS), until: iso(t) }, fetchImpl),
      query(cfg, 'count', { since: iso(t - 14 * DAY_MS), until: iso(t - 7 * DAY_MS) }, fetchImpl),
      query(cfg, 'aggregate', { by: 'day', since: iso(dailySince.getTime()), until: iso(t) }, fetchImpl),
      query(
        cfg,
        'aggregate',
        { by: 'requestPath', limit: '3', since: iso(t - 7 * DAY_MS), until: iso(t) },
        fetchImpl,
      ),
    ]);

    const parsed = {
      week: parseCount(week),
      priorWeek: parseCount(priorWeek),
      daily: parseDaily(daily, dailySince, days),
      topPages: parseTopPages(top),
    };
    if (!parsed.week || !parsed.priorWeek || !parsed.daily || !parsed.topPages) {
      logFailure('malformed Vercel response');
      return null;
    }
    return {
      week: parsed.week,
      priorWeek: parsed.priorWeek,
      daily: parsed.daily,
      topPages: parsed.topPages,
    };
  } catch (err) {
    logFailure(err instanceof Error ? err.message : String(err));
    return null;
  }
}
