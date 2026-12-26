// Facts read from a release's notes, and a short list of what they say changed.
//
// The notes are the vendor's own words, often written to persuade people to
// upgrade ("critical fix, update now"), and they reach the narrator and the
// classifier as payload. So the payload carries what the notes say as flags and
// identifiers a subscriber can check against the linked page, plus up to six
// of the notes' own list items, cleaned of links, credits and markup. An item
// that urges, rates or judges is dropped rather than carried, so the narrator
// is never handed the persuasion. Without the items, every release summary
// read "X released version Y" and said nothing about what was in it.
// Deterministic: a change must not depend on an LLM to exist.

import type { ReleaseNoteFacts } from '@platform/shared';

export type { ReleaseNoteFacts };

const MAX_ADVISORY_IDS = 10;

const CVE = /\bCVE-\d{4}-\d{4,7}\b/gi;
// GHSA ids use a restricted base-32 alphabet in three groups of four.
const GHSA = /\bGHSA(?:-[23456789cfghjmpqrvwx]{4}){3}\b/gi;
const SECURITY = /\b(?:security|vulnerabilit(?:y|ies)|exploits?)\b/i;
const BREAKING = /\bbreaking[\s-]+changes?\b/i;

const MAX_HIGHLIGHTS = 6;
const MAX_HIGHLIGHT_CHARS = 140;

// A list item that tells the reader what to do or how to feel about it is the
// vendor's persuasion, not a description of the change, so it is not carried.
const PERSUASION =
  /\b(?:critical|urgent(?:ly)?|immediately|important|strongly|recommend(?:ed|s)?|must|should|please|highly)\b|\bupdate now\b|\bupgrade now\b/i;

// Boilerplate sections and lines that describe the release process, not the release.
const BOILERPLATE =
  /^(?:full changelog|new contributors|checksums?|sha-?256|download|assets|installation|verify(?:ing)?|signatures?|thanks|contributors)\b/i;

const LIST_ITEM = /^\s{0,6}(?:[-*+]|\d{1,2}[.)])\s+(.*)$/;

/** Plain text of one markdown line: no links, images, code ticks, emphasis, credits. */
function plain(line: string): string {
  return line
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '') // images
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // links keep their words
    .replace(/<[^>]+>/g, '') // inline HTML
    .replace(/\s+by\s+@[\w-]+(?:\s+in\s+\S+)?/gi, '') // "by @user in #123"
    .replace(/\bhttps?:\/\/\S+/g, '') // bare URLs
    .replace(/@[\w-]+/g, '') // remaining mentions
    .replace(/\(?#\d+\)?/g, '') // PR and issue refs
    .replace(/\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b/g, '') // commit hashes
    .replace(/[`*_~]+/g, '') // code ticks and emphasis
    .replace(/\(\s*\)/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[\s,;:–-]+$/, '')
    .replace(/\s+(?:in|by)$/i, '') // a preposition left behind by a removed ref
    .trim();
}

function clip(text: string): string {
  if (text.length <= MAX_HIGHLIGHT_CHARS) return text;
  const cut = text.slice(0, MAX_HIGHLIGHT_CHARS);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 60 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:.–-]+$/, '')}…`;
}

/**
 * Up to six of the notes' own list items, in their order. Falls back to the
 * notes' first plain lines when they have no list. A boilerplate heading ends
 * the read, because what follows it (contributors, checksums) is not the release.
 */
export function readHighlights(body: string): string[] {
  const lines = body.split(/\r?\n/);
  const items: string[] = [];
  const prose: string[] = [];

  for (const raw of lines) {
    const heading = raw.match(/^\s{0,3}#{1,6}\s+(.*)$/);
    if (heading) {
      if (BOILERPLATE.test(plain(heading[1]))) break;
      continue;
    }
    const item = raw.match(LIST_ITEM);
    const text = plain(item ? item[1] : raw);
    if (text.length < 4 || BOILERPLATE.test(text) || PERSUASION.test(text)) continue;
    // A line that was only a link or a credit leaves nothing but punctuation.
    if (!/[a-z]{3}/i.test(text)) continue;
    (item ? items : prose).push(clip(text));
  }

  const picked = items.length > 0 ? items : prose.slice(0, 3);
  return [...new Set(picked)].slice(0, MAX_HIGHLIGHTS);
}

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
    highlights: readHighlights(body),
  };
}
