import { describe, expect, it, vi } from 'vitest';
import {
  changeChip,
  getWebsiteTraffic,
  parseCount,
  parseDaily,
  parseTopPages,
  websiteConfigFromEnv,
} from './websiteTraffic';

const cfg = { token: 'tok', teamId: 'team_1', projectId: 'prj_1' };
const NOW = new Date('2026-12-23T06:00:00.000Z');

describe('websiteConfigFromEnv', () => {
  it('needs the token, team and project', () => {
    expect(websiteConfigFromEnv({})).toBeNull();
    expect(websiteConfigFromEnv({ VERCEL_ANALYTICS_TOKEN: 't', VERCEL_TEAM_ID: 'team' })).toBeNull();
    expect(
      websiteConfigFromEnv({ VERCEL_ANALYTICS_TOKEN: ' t ', VERCEL_TEAM_ID: 'team', VERCEL_WEBSITE_PROJECT_ID: 'prj' }),
    ).toEqual({ token: 't', teamId: 'team', projectId: 'prj' });
  });
});

describe('parseCount', () => {
  it('reads visitors and page views', () => {
    expect(parseCount({ data: { visitors: 5, pageviews: 24 } })).toEqual({ visitors: 5, pageviews: 24 });
  });

  it('returns null on malformed data', () => {
    expect(parseCount({})).toBeNull();
    expect(parseCount({ data: { visitors: 'x', pageviews: 1 } })).toBeNull();
    expect(parseCount(null)).toBeNull();
  });
});

describe('parseDaily', () => {
  it('fills days Vercel leaves out with 0, oldest first', () => {
    const since = new Date('2026-12-20T06:00:00.000Z');
    const json = {
      data: [
        { timestamp: '2026-12-20T00:00:00.000Z', visitors: 3, pageviews: 3 },
        { timestamp: '2026-12-22T00:00:00.000Z', visitors: 5, pageviews: 9 },
      ],
    };
    expect(parseDaily(json, since, 4)).toEqual([3, 0, 5, 0]);
  });

  it('returns null when data is not a list', () => {
    expect(parseDaily({ data: {} }, NOW, 3)).toBeNull();
  });
});

describe('parseTopPages', () => {
  it('drops the Others bucket and sorts by visitors', () => {
    const json = {
      data: [
        { requestPath: '/coaching', visitors: 2 },
        { requestPath: 'Others', visitors: 40 },
        { requestPath: '/', visitors: 9 },
      ],
    };
    expect(parseTopPages(json)).toEqual([
      { path: '/', visitors: 9 },
      { path: '/coaching', visitors: 2 },
    ]);
  });
});

describe('changeChip', () => {
  it('labels the change and keeps it uncoloured either way', () => {
    expect(changeChip(15, 10)).toEqual({ label: '+50% vs last week', color: 'neutral' });
    expect(changeChip(5, 10)).toEqual({ label: '-50% vs last week', color: 'neutral' });
  });

  it('says so when nothing changed', () => {
    expect(changeChip(10, 10)).toEqual({ label: 'Same as last week', color: 'neutral' });
  });

  it('shows nothing with no prior week to compare with', () => {
    expect(changeChip(4, 0)).toBeNull();
  });
});

describe('getWebsiteTraffic', () => {
  function respond(url: string): unknown {
    const u = new URL(url);
    if (u.pathname.endsWith('/count')) {
      const since = Date.parse(u.searchParams.get('since')!);
      const recent = since > NOW.getTime() - 8 * 24 * 60 * 60 * 1000;
      return { data: recent ? { visitors: 12, pageviews: 30 } : { visitors: 8, pageviews: 20 } };
    }
    if (u.searchParams.get('by') === 'day') {
      return { data: [{ timestamp: '2026-12-23T00:00:00.000Z', visitors: 5, pageviews: 24 }] };
    }
    return { data: [{ requestPath: '/', visitors: 9 }] };
  }

  it('makes four scoped, authorised reads and assembles the result', async () => {
    const fetchImpl = vi.fn(async (url: string) => new Response(JSON.stringify(respond(url))));
    const result = await getWebsiteTraffic(cfg, NOW, fetchImpl);

    expect(fetchImpl).toHaveBeenCalledTimes(4);
    for (const [url, init] of fetchImpl.mock.calls as unknown as [string, RequestInit][]) {
      const u = new URL(url);
      expect(u.origin).toBe('https://api.vercel.com');
      expect(u.searchParams.get('teamId')).toBe('team_1');
      expect(u.searchParams.get('projectId')).toBe('prj_1');
      expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    }
    expect(result?.week).toEqual({ visitors: 12, pageviews: 30 });
    expect(result?.priorWeek).toEqual({ visitors: 8, pageviews: 20 });
    expect(result?.daily).toHaveLength(30);
    expect(result?.daily.at(-1)).toBe(5);
    expect(result?.topPages).toEqual([{ path: '/', visitors: 9 }]);
  });

  it('keeps every query inside the 30 days Hobby allows', async () => {
    const fetchImpl = vi.fn(async (url: string) => new Response(JSON.stringify(respond(url))));
    await getWebsiteTraffic(cfg, NOW, fetchImpl);
    const earliest = Math.min(
      ...fetchImpl.mock.calls.map(([url]) => Date.parse(new URL(url as string).searchParams.get('since')!)),
    );
    expect(NOW.getTime() - earliest).toBeLessThanOrEqual(30 * 24 * 60 * 60 * 1000);
  });

  it('returns null when Vercel refuses a read', async () => {
    const fetchImpl = vi.fn(async () => new Response('nope', { status: 403 }));
    expect(await getWebsiteTraffic(cfg, NOW, fetchImpl)).toBeNull();
  });

  it('returns null without calling Vercel when not configured', async () => {
    const fetchImpl = vi.fn();
    expect(await getWebsiteTraffic(null, NOW, fetchImpl)).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
