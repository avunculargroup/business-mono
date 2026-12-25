// GitHub security advisories published on a watched repo — the closest thing a
// repository has to a vendor's security notice.
//
// Reads the repository advisory list (published only). Diffed by GHSA id like
// releases are by release id. The advisory's own summary and description are
// the vendor's words and are not kept: the payload carries the identifiers,
// the severity the publisher assigned, and the version ranges as published.

import type {
  AdapterInput,
  EcosystemAdapter,
  EcosystemAdapterResult,
  DetectedChange,
} from '../types.js';
import { configError, configString } from '../types.js';
import { fetchJson, githubHeaders } from '../http.js';

const PER_PAGE = 30;

interface GithubAdvisory {
  ghsa_id: string;
  cve_id: string | null;
  severity: string | null;
  html_url: string;
  published_at: string | null;
  vulnerabilities?: Array<{
    vulnerable_version_range?: string | null;
    patched_versions?: string | null;
  }> | null;
}

interface AdvisoryState {
  seen_ghsa?: string[];
}

export const githubAdvisoryAdapter: EcosystemAdapter = {
  watchType: 'github_advisory',

  async detect({ config, lastState }: AdapterInput): Promise<EcosystemAdapterResult> {
    const owner = configString(config, 'owner');
    const repo = configString(config, 'repo');
    if (!owner || !repo) return configError('github_advisory needs both `owner` and `repo`');

    const result = await fetchJson<GithubAdvisory[]>(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/security-advisories?state=published&per_page=${PER_PAGE}`,
      githubHeaders(),
    );
    if (!result.ok) return result;
    if (!Array.isArray(result.data)) {
      return { ok: false, error: { kind: 'parse', message: 'expected an array of advisories' } };
    }

    const advisories = result.data.filter((a) => typeof a?.ghsa_id === 'string');
    const nextState = { seen_ghsa: advisories.map((a) => a.ghsa_id) };

    // First run: anchor only, like releases. The repo's whole advisory history
    // is a matter of record, not news; a new advisory from here on is.
    const state = lastState as AdvisoryState | null;
    if (!Array.isArray(state?.seen_ghsa)) return { ok: true, changes: [], nextState };

    const seen = new Set(state.seen_ghsa);
    const changes: DetectedChange[] = advisories
      .filter((a) => !seen.has(a.ghsa_id))
      .reverse()
      .map((advisory) => {
        const first = advisory.vulnerabilities?.[0];
        return {
          changeType: 'advisory' as const,
          title: `${repo} advisory ${advisory.ghsa_id}`,
          payload: {
            ghsa_id: advisory.ghsa_id,
            cve_id: advisory.cve_id ?? null,
            severity: advisory.severity ?? 'unknown',
            affected_range: first?.vulnerable_version_range ?? undefined,
            patched_versions: first?.patched_versions ?? null,
            published_at: advisory.published_at ?? undefined,
            url: advisory.html_url,
          },
          dedupKey: `advisory:${advisory.ghsa_id}`,
          occurredAt: advisory.published_at,
          externalUrl: advisory.html_url,
        };
      });

    return { ok: true, changes, nextState };
  },
};
