// GitHub releases (or tags) for a watched repo — the version-shaped adapter.
//
// Diffing is by release id against last_state, not by "newest is different":
// a vendor can publish two releases between ticks, and a repo can retract one.
// Ids we have never seen are new; everything else is not.

import type {
  AdapterInput,
  EcosystemAdapter,
  EcosystemAdapterResult,
  DetectedChange,
} from '../types.js';
import { configBoolean, configError, configString } from '../types.js';
import { fetchJson, githubHeaders } from '../http.js';
import { readReleaseNotes } from '../releaseNotes.js';

// One page is plenty: a watch that falls more than 30 releases behind has been
// broken for months, and the anchor reset is the right behaviour anyway.
const PER_PAGE = 30;

interface GithubRelease {
  id: number;
  tag_name: string;
  name: string | null;
  draft: boolean;
  prerelease: boolean;
  published_at: string | null;
  html_url: string;
  /** The release notes, Markdown. Read for facts, never stored. */
  body?: string | null;
}

interface GithubTag {
  name: string;
  commit: { sha: string };
}

interface ReleaseState {
  seen_ids?: number[];
  latest_tag?: string | null;
  seen_tags?: string[];
}

export const githubReleaseAdapter: EcosystemAdapter = {
  watchType: 'github_release',

  async detect({ config, lastState }: AdapterInput): Promise<EcosystemAdapterResult> {
    const owner = configString(config, 'owner');
    const repo = configString(config, 'repo');
    if (!owner || !repo) return configError('github_release needs both `owner` and `repo`');

    const pattern = configString(config, 'tag_pattern');
    let match: TagMatch;
    try {
      match = tagMatcher(pattern);
    } catch {
      return configError('github_release `tag_pattern` is not a valid regular expression');
    }

    const state = lastState as ReleaseState | null;
    const track = configString(config, 'track') ?? 'releases';
    if (track === 'tags') return detectTags(owner, repo, match, state);

    const releases = await detectReleases(
      owner,
      repo,
      configBoolean(config, 'include_prereleases'),
      match,
      state,
    );
    // `auto` reads Releases, and falls back to tags for a repo that publishes
    // none — Coldcard, Trezor firmware, Jade and Electrum only push tags, and a
    // releases watch on them stays healthy and silent forever.
    if (track === 'auto' && releases.ok && releases.publishesNone) {
      return detectTags(owner, repo, match, state);
    }
    return releases;
  },
};

/**
 * Which tags a watch follows, and the version each one names.
 *
 * Monorepos tag every package (`@ledgerhq/live-desktop@2.95.0` beside
 * `@ledgerhq/live-mobile@3.80.0`), and some firmware repos tag two editions
 * (`firmware/v9.27.1`, `firmware-btc-only/v9.27.1`). `tag_pattern` keeps the
 * watch to one product; a capture group, if it has one, is the version shown.
 */
type TagMatch = (tag: string) => string | null;

function tagMatcher(pattern: string | undefined): TagMatch {
  if (!pattern) return (tag) => tag;
  const regex = new RegExp(pattern);
  return (tag) => {
    const found = regex.exec(tag);
    if (!found) return null;
    return found[1] ?? tag;
  };
}

async function detectReleases(
  owner: string,
  repo: string,
  includePrereleases: boolean,
  match: TagMatch,
  lastState: ReleaseState | null,
): Promise<EcosystemAdapterResult & { publishesNone?: boolean }> {
  const result = await fetchJson<GithubRelease[]>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases?per_page=${PER_PAGE}`,
    githubHeaders(),
  );
  if (!result.ok) return result;
  if (!Array.isArray(result.data)) {
    return { ok: false, error: { kind: 'parse', message: 'expected an array of releases' } };
  }

  // Drafts are not published events. Pre-releases are opt-in: most vendors ship
  // release candidates continuously, and a feed full of RCs buries the signal.
  const published = result.data.filter((r) => !r.draft);
  const releases = published
    .filter((r) => includePrereleases || !r.prerelease)
    .filter((r) => match(r.tag_name) !== null);

  const seenIds = new Set(lastState?.seen_ids ?? []);
  const nextState = {
    seen_ids: releases.map((r) => r.id).slice(0, PER_PAGE),
    latest_tag: releases[0]?.tag_name ?? null,
  };

  // First run: anchor only. Everything the vendor has ever shipped is not news.
  // A state with no seen_ids was anchored on tags (an `auto` watch whose repo
  // has started publishing Releases), so it is a first run here too, or every
  // release on the page would arrive at once.
  if (!Array.isArray(lastState?.seen_ids)) {
    return { ok: true, changes: [], nextState, publishesNone: published.length === 0 };
  }

  const previousTag = lastState.latest_tag ?? null;
  const fresh = releases.filter((r) => !seenIds.has(r.id));

  // Oldest first, so a burst of releases reads chronologically in the feed.
  const changes: DetectedChange[] = fresh.reverse().map((release, index) => ({
    changeType: 'release' as const,
    title: `${repo} ${release.tag_name}`,
    payload: {
      // Only the first change in a burst can claim the previously-anchored
      // version as its predecessor; the rest follow the one before them.
      old_version: versionOf(index === 0 ? previousTag : fresh[index - 1].tag_name, match),
      new_version: match(release.tag_name) ?? release.tag_name,
      tag: release.tag_name,
      name: release.name,
      prerelease: release.prerelease,
      published_at: release.published_at,
      url: release.html_url,
      notes: readReleaseNotes(release.body),
    },
    dedupKey: `release:${release.id}`,
    occurredAt: release.published_at,
    externalUrl: release.html_url,
  }));

  return { ok: true, changes, nextState, publishesNone: published.length === 0 };
}

/** The version a previous tag names, or null when there was none. */
function versionOf(tag: string | null, match: TagMatch): string | null {
  if (!tag) return null;
  return match(tag) ?? tag;
}

async function detectTags(
  owner: string,
  repo: string,
  match: TagMatch,
  lastState: ReleaseState | null,
): Promise<EcosystemAdapterResult> {
  const result = await fetchJson<GithubTag[]>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/tags?per_page=${PER_PAGE}`,
    githubHeaders(),
  );
  if (!result.ok) return result;
  if (!Array.isArray(result.data)) {
    return { ok: false, error: { kind: 'parse', message: 'expected an array of tags' } };
  }

  const tags = result.data.filter((t) => match(t.name) !== null);
  const nextState = { seen_tags: tags.map((t) => t.name), latest_tag: tags[0]?.name ?? null };
  // First run, or a watch that read Releases until now (a switch to tags, or
  // an `auto` fallback): anchor only, so the repo's whole tag history is not news.
  if (!Array.isArray(lastState?.seen_tags)) return { ok: true, changes: [], nextState };

  const seenTags = new Set(lastState.seen_tags ?? []);
  const previousTag = lastState.latest_tag ?? null;
  const fresh = tags.filter((t) => !seenTags.has(t.name));

  // A tag carries no publish date — occurredAt is null rather than invented,
  // and the feed falls back to detected_at for ordering.
  const changes: DetectedChange[] = fresh.reverse().map((tag, index) => ({
    changeType: 'release' as const,
    title: `${repo} ${tag.name}`,
    payload: {
      old_version: versionOf(index === 0 ? previousTag : fresh[index - 1].name, match),
      new_version: match(tag.name) ?? tag.name,
      tag: tag.name,
      commit: tag.commit?.sha ?? null,
      url: `https://github.com/${owner}/${repo}/releases/tag/${tag.name}`,
    },
    dedupKey: `tag:${tag.name}`,
    occurredAt: null,
    externalUrl: `https://github.com/${owner}/${repo}/releases/tag/${tag.name}`,
  }));

  return { ok: true, changes, nextState };
}
