import { describe, it, expect, vi, afterEach } from 'vitest';
import { githubRepoAdapter, licenceName } from './githubRepo.js';

const NOW = new Date('2026-12-25T00:00:00Z');
const config = { owner: 'cryptoadvance', repo: 'specter-desktop', silence_days: 365 };

function stub(repo: Record<string, unknown>, releases: unknown[] = []) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => ({
      ok: true,
      status: 200,
      headers: new Headers(),
      text: async () =>
        JSON.stringify(
          String(url).includes('/releases')
            ? releases
            : {
                archived: false,
                html_url: 'https://github.com/cryptoadvance/specter-desktop',
                updated_at: '2026-12-01T00:00:00Z',
                license: { spdx_id: 'MIT' },
                ...repo,
              },
        ),
    })),
  );
}

const recent = [{ published_at: '2026-11-01T00:00:00Z', draft: false }];
const old = [
  { published_at: '2026-12-01T00:00:00Z', draft: true },
  { published_at: '2025-06-01T00:00:00Z', draft: false },
];

afterEach(() => vi.unstubAllGlobals());

describe('githubRepoAdapter', () => {
  it('reports nothing for an active, unarchived repo and anchors its state', async () => {
    stub({}, recent);
    const result = await githubRepoAdapter.detect({ config, lastState: null, now: NOW });

    expect(result.ok && result.changes).toEqual([]);
    expect(result.ok && result.nextState).toEqual({
      archived: false,
      licence: 'MIT',
      silence_reported_for: null,
    });
  });

  it('reports an archived repo, on the first run too', async () => {
    stub({ archived: true }, recent);
    const result = await githubRepoAdapter.detect({ config, lastState: null, now: NOW });

    expect(result.ok && result.changes.map((c) => [c.changeType, c.title])).toEqual([
      ['discontinuity', 'Repository archived'],
    ]);
  });

  it('does not report the same archived repo twice', async () => {
    stub({ archived: true }, recent);
    const result = await githubRepoAdapter.detect({
      config,
      lastState: { archived: true, licence: 'MIT', silence_reported_for: null },
      now: NOW,
    });

    expect(result.ok && result.changes).toEqual([]);
  });

  it('reports a licence change as old to new, after the first run', async () => {
    stub({ license: { spdx_id: 'NOASSERTION' } }, recent);
    const first = await githubRepoAdapter.detect({ config, lastState: null, now: NOW });
    const later = await githubRepoAdapter.detect({
      config,
      lastState: { archived: false, licence: 'MIT', silence_reported_for: null },
      now: NOW,
    });

    expect(first.ok && first.changes).toEqual([]);
    expect(later.ok && later.changes[0]).toMatchObject({
      changeType: 'policy_change',
      title: 'Licence changed to Unrecognised licence',
      payload: { content_kind: 'licence', previous_state: 'MIT', current_state: 'Unrecognised licence' },
    });
  });

  it('reports a long silence once per lapse, skipping drafts', async () => {
    stub({}, old);
    const first = await githubRepoAdapter.detect({ config, lastState: null, now: NOW });

    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.changes).toHaveLength(1);
    expect(first.changes[0]).toMatchObject({
      changeType: 'staleness',
      title: 'No new version for 572 days',
      dedupKey: 'silence:2025-06-01T00:00:00Z',
      payload: { metric: 'release', days_since: 572, expected_cadence_days: 365, days_overdue: 207 },
    });

    const again = await githubRepoAdapter.detect({ config, lastState: first.nextState as Record<string, unknown>, now: NOW });
    expect(again.ok && again.changes).toEqual([]);
  });

  it('calls a repo with no Releases neither silent nor active', async () => {
    stub({}, []);
    const result = await githubRepoAdapter.detect({ config, lastState: null, now: NOW });

    expect(result.ok && result.changes).toEqual([]);
  });

  it('rejects a non-positive silence window', async () => {
    expect(
      await githubRepoAdapter.detect({ config: { ...config, silence_days: 0 }, lastState: null, now: NOW }),
    ).toMatchObject({ ok: false, error: { kind: 'config' } });
  });
});

describe('licenceName', () => {
  it('puts GitHub placeholders into words', () => {
    expect(licenceName('GPL-3.0')).toBe('GPL-3.0');
    expect(licenceName('NOASSERTION')).toBe('Unrecognised licence');
    expect(licenceName(null)).toBe('No licence');
  });
});
