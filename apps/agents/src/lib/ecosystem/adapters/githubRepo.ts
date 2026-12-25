// The state of a watched GitHub repository, beside its releases.
//
// Three facts a release watch cannot see:
//
//   - archived: the maintainers marked the repo read-only. Reported as a
//     `discontinuity` — no further changes are planned there.
//   - licence: the licence GitHub detects changed, such as a move from an open
//     source licence to a source-available one. Reported as a `policy_change`.
//   - silence: no new release for longer than the watch's `silence_days`.
//     Reported as `staleness`, like an overdue attestation: detected by
//     absence, once per lapse, and on the first run if already lapsed.
//
// Each is phrased as what the repository shows, never as a judgement on the
// project. A quiet repo may be finished, not abandoned.

import type {
  AdapterInput,
  EcosystemAdapter,
  EcosystemAdapterResult,
  DetectedChange,
} from '../types.js';
import { configError, configNumber, configString } from '../types.js';
import { fetchJson, githubHeaders } from '../http.js';

const MS_PER_DAY = 86_400_000;
const DEFAULT_SILENCE_DAYS = 365;

interface GithubRepo {
  archived: boolean;
  html_url: string;
  updated_at?: string | null;
  license?: { spdx_id?: string | null } | null;
}

interface GithubRelease {
  published_at: string | null;
  draft: boolean;
}

interface RepoState {
  archived?: boolean;
  licence?: string;
  silence_reported_for?: string | null;
}

/** GitHub's SPDX id, in words a reader can follow when it is not a real id. */
export function licenceName(spdx: string | null | undefined): string {
  if (!spdx) return 'No licence';
  if (spdx === 'NOASSERTION') return 'Unrecognised licence';
  return spdx;
}

export const githubRepoAdapter: EcosystemAdapter = {
  watchType: 'github_repo',

  async detect({ config, lastState, now }: AdapterInput): Promise<EcosystemAdapterResult> {
    const owner = configString(config, 'owner');
    const repo = configString(config, 'repo');
    if (!owner || !repo) return configError('github_repo needs both `owner` and `repo`');
    const silenceDays = configNumber(config, 'silence_days') ?? DEFAULT_SILENCE_DAYS;
    if (silenceDays <= 0) return configError('`silence_days` must be greater than zero');

    const base = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
    const repoResult = await fetchJson<GithubRepo>(base, githubHeaders());
    if (!repoResult.ok) return repoResult;
    const info = repoResult.data;
    if (!info || typeof info.archived !== 'boolean') {
      return { ok: false, error: { kind: 'parse', message: 'expected a repository object' } };
    }

    const releasesResult = await fetchJson<GithubRelease[]>(`${base}/releases?per_page=10`, githubHeaders());
    if (!releasesResult.ok) return releasesResult;
    const lastRelease = Array.isArray(releasesResult.data)
      ? releasesResult.data.find((r) => !r.draft && r.published_at)?.published_at ?? null
      : null;

    const state = lastState as RepoState | null;
    const licence = licenceName(info.license?.spdx_id);
    const slug = `${owner}/${repo}`;
    const changes: DetectedChange[] = [];

    // Archived: reported on a change, and on the first run if already archived,
    // because a watch started on a stopped project should say so.
    if (info.archived && state?.archived !== true) {
      changes.push({
        changeType: 'discontinuity',
        title: 'Repository archived',
        payload: { signal: 'repo_archived', repo: slug, url: info.html_url },
        dedupKey: `archived:${slug}:${info.updated_at ?? now.toISOString().slice(0, 10)}`,
        occurredAt: null,
        externalUrl: info.html_url,
      });
    }

    // Licence: anchored on the first run, reported when it moves.
    if (state && typeof state.licence === 'string' && state.licence !== licence) {
      changes.push({
        changeType: 'policy_change',
        title: `Licence changed to ${licence}`,
        payload: {
          content_kind: 'licence',
          previous_state: state.licence,
          current_state: licence,
          repo: slug,
          url: info.html_url,
        },
        dedupKey: `licence:${state.licence}->${licence}:${now.toISOString().slice(0, 10)}`,
        occurredAt: null,
        externalUrl: info.html_url,
      });
    }

    // Silence: only when there has been a release to measure from. A repo that
    // never publishes Releases is not silent, it just uses tags.
    let silenceReportedFor = state?.silence_reported_for ?? null;
    if (lastRelease) {
      const daysSince = Math.floor((now.getTime() - Date.parse(lastRelease)) / MS_PER_DAY);
      if (daysSince > silenceDays && silenceReportedFor !== lastRelease) {
        changes.push({
          changeType: 'staleness',
          title: `No new version for ${daysSince} days`,
          payload: {
            metric: 'release',
            last_event_at: lastRelease,
            days_since: daysSince,
            expected_cadence_days: silenceDays,
            days_overdue: daysSince - silenceDays,
            url: `${info.html_url}/releases`,
          },
          dedupKey: `silence:${lastRelease}`,
          occurredAt: null,
          externalUrl: `${info.html_url}/releases`,
        });
        silenceReportedFor = lastRelease;
      }
    }

    return {
      ok: true,
      changes,
      nextState: { archived: info.archived, licence, silence_reported_for: silenceReportedFor },
    };
  },
};
