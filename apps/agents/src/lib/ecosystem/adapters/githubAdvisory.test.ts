import { describe, it, expect, vi, afterEach } from 'vitest';
import { githubAdvisoryAdapter } from './githubAdvisory.js';

const NOW = new Date('2026-12-25T00:00:00Z');
const config = { owner: 'Coldcard', repo: 'firmware' };

// Shape of GitHub's repository security-advisories endpoint, trimmed to the
// fields the adapter reads plus the vendor text it must not keep.
const advisories = [
  {
    ghsa_id: 'GHSA-cfgh-23f4-mpqr',
    cve_id: 'CVE-2026-31337',
    severity: 'high',
    summary: 'Critical flaw, update immediately',
    description: 'Long vendor text',
    html_url: 'https://github.com/Coldcard/firmware/security/advisories/GHSA-cfgh-23f4-mpqr',
    published_at: '2026-12-20T00:00:00Z',
    vulnerabilities: [{ vulnerable_version_range: '< 5.6.0', patched_versions: '5.6.0' }],
  },
  {
    ghsa_id: 'GHSA-wxvr-2345-6789',
    cve_id: null,
    severity: 'low',
    html_url: 'https://github.com/Coldcard/firmware/security/advisories/GHSA-wxvr-2345-6789',
    published_at: '2026-01-02T00:00:00Z',
    vulnerabilities: null,
  },
];

function stub(body: unknown, status = 200) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: status >= 200 && status < 300,
      status,
      headers: new Headers(),
      text: async () => JSON.stringify(body),
    })),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('githubAdvisoryAdapter', () => {
  it('anchors on the first run, so the repo history is not news', async () => {
    stub(advisories);
    const result = await githubAdvisoryAdapter.detect({ config, lastState: null, now: NOW });

    expect(result.ok && result.changes).toEqual([]);
    expect(result.ok && result.nextState).toEqual({
      seen_ghsa: ['GHSA-cfgh-23f4-mpqr', 'GHSA-wxvr-2345-6789'],
    });
  });

  it('reports a new advisory with its identifiers and published ranges only', async () => {
    stub(advisories);
    const result = await githubAdvisoryAdapter.detect({
      config,
      lastState: { seen_ghsa: ['GHSA-wxvr-2345-6789'] },
      now: NOW,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.changes).toHaveLength(1);
    expect(result.changes[0]).toMatchObject({
      changeType: 'advisory',
      dedupKey: 'advisory:GHSA-cfgh-23f4-mpqr',
      occurredAt: '2026-12-20T00:00:00Z',
      payload: {
        ghsa_id: 'GHSA-cfgh-23f4-mpqr',
        cve_id: 'CVE-2026-31337',
        severity: 'high',
        affected_range: '< 5.6.0',
        patched_versions: '5.6.0',
      },
    });
    expect(JSON.stringify(result.changes[0])).not.toMatch(/Critical flaw|vendor text/);
  });

  it('separates a missing repo from a malformed answer', async () => {
    stub({}, 404);
    expect(await githubAdvisoryAdapter.detect({ config, lastState: null, now: NOW })).toMatchObject({
      ok: false,
      error: { kind: 'not_found' },
    });

    stub({ message: 'not a list' });
    expect(await githubAdvisoryAdapter.detect({ config, lastState: null, now: NOW })).toMatchObject({
      ok: false,
      error: { kind: 'parse' },
    });
  });

  it('reports a config problem when owner or repo is missing', async () => {
    expect(
      await githubAdvisoryAdapter.detect({ config: { owner: 'x' }, lastState: null, now: NOW }),
    ).toMatchObject({ ok: false, error: { kind: 'config' } });
  });
});
