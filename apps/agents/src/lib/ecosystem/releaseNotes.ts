// Facts read from a release's notes, without keeping the notes.
//
// The notes are the vendor's own words, written to persuade people to upgrade
// ("critical fix, update now"), and they reach the narrator and the classifier
// as payload. So the payload carries what the notes *say*, as flags and
// identifiers a subscriber can check against the linked page, and never the
// text itself. Deterministic: a change must not depend on an LLM to exist.

import type { ReleaseNoteFacts } from '@platform/shared';

export type { ReleaseNoteFacts };

const MAX_ADVISORY_IDS = 10;

const CVE = /\bCVE-\d{4}-\d{4,7}\b/gi;
// GHSA ids use a restricted base-32 alphabet in three groups of four.
const GHSA = /\bGHSA(?:-[23456789cfghjmpqrvwx]{4}){3}\b/gi;
const SECURITY = /\b(?:security|vulnerabilit(?:y|ies)|exploits?)\b/i;
const BREAKING = /\bbreaking[\s-]+changes?\b/i;

/**
 * Read the facts out of a release body. `null` when there are no notes to
 * read, which is different from notes that mention nothing.
 */
export function readReleaseNotes(body: string | null | undefined): ReleaseNoteFacts | null {
  if (typeof body !== 'string' || body.trim() === '') return null;

  // Canonical forms: CVE-2026-12345, and GHSA-xxxx-xxxx-xxxx in lower case.
  const found = [
    ...(body.match(CVE) ?? []).map((id) => id.toUpperCase()),
    ...(body.match(GHSA) ?? []).map((id) => `GHSA${id.slice(4).toLowerCase()}`),
  ];
  const advisoryIds = [...new Set(found)].slice(0, MAX_ADVISORY_IDS);

  return {
    mentions_security: advisoryIds.length > 0 || SECURITY.test(body),
    mentions_breaking_change: BREAKING.test(body),
    advisory_ids: advisoryIds,
  };
}
