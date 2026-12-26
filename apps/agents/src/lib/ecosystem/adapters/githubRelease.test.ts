import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { githubReleaseAdapter } from './githubRelease.js';

// Shape recorded from the GitHub REST releases endpoint (fields trimmed to the
// ones the adapter reads). Includes a pre-release and a draft, because both are
// filtered and both have burned feeds elsewhere in the app.
const releases = JSON.parse(
  readFileSync(new URL('./__fixtures__/github-releases.json', import.meta.url), 'utf8'),
);

const NOW = new Date('2026-07-29T00:00:00Z');

function mockFetch(body: unknown, status = 200) {
  return vi.fn(async () => ({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    text: async () => JSON.stringify(body),
  })) as unknown as typeof fetch;
}

const config = { owner: 'Coldcard', repo: 'firmware' };

beforeEach(() => {
  vi.stubGlobal('fetch', mockFetch(releases));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('githubReleaseAdapter', () => {
  it('reports nothing on the first run and just anchors', async () => {
    const result = await githubReleaseAdapter.detect({ config, lastState: null, now: NOW });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Forty historical releases in the feed on day one would be noise a director
    // has to dismiss before reaching anything that matters.
    expect(result.changes).toEqual([]);
    expect(result.nextState).toMatchObject({ latest_tag: 'v6.3.4' });
  });

  it('emits only releases it has not seen before', async () => {
    const result = await githubReleaseAdapter.detect({
      config,
      lastState: { seen_ids: [183990003], latest_tag: 'v6.3.3' },
      now: NOW,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.changes).toHaveLength(1);
    expect(result.changes[0]).toMatchObject({
      changeType: 'release',
      title: 'firmware v6.3.4',
      dedupKey: 'release:184238001',
      occurredAt: '2026-07-12T02:00:00Z',
    });
    expect(result.changes[0].payload).toMatchObject({
      old_version: 'v6.3.3',
      new_version: 'v6.3.4',
    });
  });

  it('carries facts and the listed changes from the release notes', async () => {
    const result = await githubReleaseAdapter.detect({
      config,
      lastState: { seen_ids: [183990003], latest_tag: 'v6.3.3' },
      now: NOW,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { payload } = result.changes[0];
    expect(payload.notes).toEqual({
      mentions_security: true,
      mentions_breaking_change: false,
      advisory_ids: ['CVE-2026-31337'],
      highlights: ['Fixes a vulnerability in PSBT parsing (CVE-2026-31337).', 'Updated translations.'],
    });
  });

  it('records no notes for a release published without any', async () => {
    const result = await githubReleaseAdapter.detect({
      config,
      lastState: { seen_ids: [184238001], latest_tag: 'v6.3.2' },
      now: NOW,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.changes.map((c) => c.payload.notes)).toEqual([null]);
  });

  it('skips drafts and pre-releases unless pre-releases are opted in', async () => {
    const withoutPre = await githubReleaseAdapter.detect({
      config,
      lastState: { seen_ids: [], latest_tag: null },
      now: NOW,
    });
    const withPre = await githubReleaseAdapter.detect({
      config: { ...config, include_prereleases: true },
      lastState: { seen_ids: [], latest_tag: null },
      now: NOW,
    });

    expect(withoutPre.ok && withoutPre.changes.map((c) => c.payload.new_version)).toEqual([
      'v6.3.3',
      'v6.3.4',
    ]);
    expect(withPre.ok && withPre.changes.map((c) => c.payload.new_version)).toEqual([
      'v6.3.3',
      'v6.3.4-rc1',
      'v6.3.4',
    ]);
    // The draft never appears in either.
    const allVersions = [
      ...(withoutPre.ok ? withoutPre.changes : []),
      ...(withPre.ok ? withPre.changes : []),
    ].map((c) => c.payload.new_version);
    expect(allVersions).not.toContain('v6.3.3-draft');
  });

  it('chains old_version through a burst rather than repeating the anchor', async () => {
    const result = await githubReleaseAdapter.detect({
      config,
      lastState: { seen_ids: [], latest_tag: 'v6.3.2' },
      now: NOW,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.changes.map((c) => [c.payload.old_version, c.payload.new_version])).toEqual([
      ['v6.3.2', 'v6.3.3'],
      ['v6.3.3', 'v6.3.4'],
    ]);
  });

  it('produces a stable dedup key across runs, so a re-run adds nothing new', async () => {
    const first = await githubReleaseAdapter.detect({
      config,
      lastState: { seen_ids: [183990003], latest_tag: 'v6.3.3' },
      now: NOW,
    });
    const second = await githubReleaseAdapter.detect({
      config,
      lastState: { seen_ids: [183990003], latest_tag: 'v6.3.3' },
      now: NOW,
    });

    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(first.changes[0].dedupKey).toBe(second.changes[0].dedupKey);
  });

  it('falls back to tags in auto mode when the repo publishes no Releases', async () => {
    const tags = [
      { name: 'v6.3.5', commit: { sha: 'c3' } },
      { name: 'v6.3.4', commit: { sha: 'c2' } },
    ];
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      status: 200,
      headers: new Headers(),
      text: async () => JSON.stringify(String(url).includes('/releases') ? [] : tags),
    })) as unknown as typeof fetch;
    vi.stubGlobal('fetch', fetchMock);

    const result = await githubReleaseAdapter.detect({
      config: { ...config, track: 'auto' },
      lastState: { seen_tags: ['v6.3.4'], latest_tag: 'v6.3.4' },
      now: NOW,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.changes.map((c) => c.payload.new_version)).toEqual(['v6.3.5']);
    expect(result.changes[0].payload.old_version).toBe('v6.3.4');
  });

  it('stays on Releases in auto mode when the repo publishes them', async () => {
    const result = await githubReleaseAdapter.detect({
      config: { ...config, track: 'auto' },
      lastState: { seen_ids: [183990003], latest_tag: 'v6.3.3' },
      now: NOW,
    });

    expect(result.ok && result.changes.map((c) => c.dedupKey)).toEqual(['release:184238001']);
  });

  it('anchors without emitting when a watch moves from Releases to tags', async () => {
    vi.stubGlobal('fetch', mockFetch([{ name: 'v6.3.5', commit: { sha: 'c3' } }]));

    // Coldcard's live state: a releases watch that never saw a release.
    const result = await githubReleaseAdapter.detect({
      config: { ...config, track: 'tags' },
      lastState: { seen_ids: [], latest_tag: null },
      now: NOW,
    });

    expect(result.ok && result.changes).toEqual([]);
    expect(result.ok && result.nextState).toMatchObject({ seen_tags: ['v6.3.5'] });
  });

  it('follows only the tags a pattern names, showing the captured version', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch([
        { name: 'firmware-btc-only/v9.27.1', commit: { sha: 'c4' } },
        { name: 'firmware/v9.27.1', commit: { sha: 'c3' } },
        { name: 'firmware-btc-only/v9.27.0', commit: { sha: 'c2' } },
      ]),
    );

    const result = await githubReleaseAdapter.detect({
      config: { ...config, track: 'tags', tag_pattern: '^firmware-btc-only/v(.+)$' },
      lastState: { seen_tags: ['firmware-btc-only/v9.27.0'], latest_tag: 'firmware-btc-only/v9.27.0' },
      now: NOW,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.changes).toHaveLength(1);
    expect(result.changes[0].payload).toMatchObject({ old_version: '9.27.0', new_version: '9.27.1' });
    expect(result.nextState).toMatchObject({ latest_tag: 'firmware-btc-only/v9.27.1' });
  });

  it('filters Releases by the pattern too, for a monorepo', async () => {
    const result = await githubReleaseAdapter.detect({
      config: { ...config, tag_pattern: '^v6\\.3\\.3$' },
      lastState: { seen_ids: [], latest_tag: null },
      now: NOW,
    });

    expect(result.ok && result.changes.map((c) => c.payload.new_version)).toEqual(['v6.3.3']);
  });

  it('reports a config problem for a pattern that is not a regular expression', async () => {
    const result = await githubReleaseAdapter.detect({
      config: { ...config, tag_pattern: '(' },
      lastState: null,
      now: NOW,
    });

    expect(result).toMatchObject({ ok: false, error: { kind: 'config' } });
  });

  it('reports a config problem when owner or repo is missing', async () => {
    const result = await githubReleaseAdapter.detect({ config: { owner: 'x' }, lastState: null, now: NOW });

    expect(result).toMatchObject({ ok: false, error: { kind: 'config' } });
  });

  it('separates a missing repo from a rate limit', async () => {
    vi.stubGlobal('fetch', mockFetch({}, 404));
    const missing = await githubReleaseAdapter.detect({ config, lastState: null, now: NOW });

    vi.stubGlobal('fetch', mockFetch({}, 429));
    const limited = await githubReleaseAdapter.detect({ config, lastState: null, now: NOW });

    expect(missing).toMatchObject({ ok: false, error: { kind: 'not_found' } });
    expect(limited).toMatchObject({ ok: false, error: { kind: 'rate_limit' } });
  });

  it('treats a non-array body as a parse failure rather than an empty read', async () => {
    vi.stubGlobal('fetch', mockFetch({ message: 'Not Found' }));

    const result = await githubReleaseAdapter.detect({ config, lastState: null, now: NOW });

    expect(result).toMatchObject({ ok: false, error: { kind: 'parse' } });
  });
});
