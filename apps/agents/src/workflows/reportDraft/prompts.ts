// Prompts and pure helpers for drafting a Minute report. Kept apart from
// index.ts so they can be tested without a model or a database.

import { COPY_LINT_RULES, WORDS_TO_AVOID } from '@platform/shared';

/** The most of a report's text the model reads. A quarterly review runs long. */
export const MAX_REPORT_CHARS = 24_000;

/** Key points the page shows at most. */
export const MAX_KEY_POINTS = 5;

/** The words a summary may run to. The prompt asks for 40 at most. */
export const MAX_SUMMARY_WORDS = 60;

/**
 * Where a stored date came from, when it can be shown as the publisher's date.
 * A PDF's metadata date is often the template's (ECB papers read 2016), and an
 * HTTP Last-Modified is when the file last changed, so neither is shown.
 */
const TRUSTED_DATE_SOURCES = new Set(['scraped', 'feed']);

export function publishedOn(publishedAt: string | null, source: string | null): string | null {
  if (!publishedAt || !source || !TRUSTED_DATE_SOURCES.has(source)) return null;
  return /^\d{4}-\d{2}-\d{2}/.test(publishedAt) ? publishedAt.slice(0, 10) : null;
}

/** Full names for the short forms report watch's source names start with. */
const PUBLISHER_NAMES: Record<string, string> = {
  BIS: 'Bank for International Settlements',
  ECB: 'European Central Bank',
  RBA: 'Reserve Bank of Australia',
  'Federal Reserve': 'Federal Reserve Board',
  'River Financial': 'River',
};

/**
 * The publisher, from a report's stored publisher (`BIS — Research papers`).
 * The series after the dash is dropped: a subscriber reads who published it.
 * Pure.
 */
export function publisherName(publisher: string): string {
  const head = publisher.split(' — ')[0]!.trim();
  return PUBLISHER_NAMES[head] ?? head;
}

/** Tidy the model's answer: trimmed, no empty or duplicate points, capped. Pure. */
export function tidyDraft(draft: { kind: string; summary: string; key_points: string[] }): {
  kind: string;
  summary: string;
  keyPoints: string[];
} {
  const seen = new Set<string>();
  const keyPoints = draft.key_points
    .map((point) => point.trim().replace(/^[-•]\s*/, ''))
    .filter((point) => point.length > 0 && !seen.has(point) && (seen.add(point), true))
    .slice(0, MAX_KEY_POINTS);
  const kind = draft.kind.trim();
  return {
    kind: kind.length > 0 && kind.length <= 40 ? kind[0]!.toUpperCase() + kind.slice(1) : 'Report',
    summary: draft.summary.trim(),
    keyPoints,
  };
}

/** Why a draft is not usable, or null when it is. Pure. */
export function draftProblem(draft: { summary: string; keyPoints: string[] }): string | null {
  if (!draft.summary) return 'no summary';
  const words = draft.summary.split(/\s+/).filter(Boolean).length;
  if (words > MAX_SUMMARY_WORDS) return `summary is ${words} words`;
  if (/^(?:let me|i'll|i will|alright|step \d)/im.test(draft.summary)) return 'working notes in the summary';
  return null;
}

function ruleNames(): string {
  return [...COPY_LINT_RULES, ...WORDS_TO_AVOID].map((rule) => rule.name).join(', ');
}

export function buildDraftPrompt(input: {
  title: string;
  publisher: string;
  body: string;
}): string {
  const text = input.body.trim();
  const body = text.length > MAX_REPORT_CHARS ? `${text.slice(0, MAX_REPORT_CHARS)}\n[…cut]` : text;

  return `Write the summary and key points Minute shows for one report.

Minute is Bitcoin Treasury Solutions' reference app for Australian boards, CFOs and SMSF trustees. Its Reports section lists reports other publishers released, each linked to the publisher's own page. BTS gives no financial advice and holds no AFS licence, so these words say what the report says, never what a reader should do about it.

## The report
Title: ${input.title}
Publisher: ${input.publisher}

## Write only from the report
Every fact comes from the report text below. Do not add facts, figures or dates from memory. Attribute the report's claims to its publisher ("The BIS reports", "River estimates"). Never say what the report means for a reader's holdings, treasury, fund or decisions, and never predict a price.

## Shape
- kind: what the publisher calls this document, in two or three words, such as "Quarterly review", "Working paper", "FEDS Note" or "Research". Leave it empty if the text does not say.
- summary: one or two plain sentences, 40 words at most, on what the report found or sets out.
- key_points: two to five points, each one plain sentence of its own, with the report's figures where it gives them.
- Australian English. Bitcoin capitalised for the network, lowercase for the unit. No exclamation marks.

## Copy rules
Do not use any of these: ${ruleNames()}.

## Return
Answer only with the three fields, straight away. Do not search, save or log anything, and do not describe your steps.

## Report text
${body}`;
}

export function buildDraftLexPrompt(input: {
  title: string;
  publisher: string;
  summary: string;
  keyPoints: string[];
}): string {
  const points = input.keyPoints.map((point) => `- ${point}`).join('\n') || '- (none)';
  return `Review this Minute report summary for advice risk.

Minute lists reports other publishers released, with BTS's summary and key points and a link to the original. Its readers include SMSF trustees, so read it strictly. It passes when it states what the report says, attributed to the publisher, without telling the reader what to do, implying a holding suits them, saying what the report means for their own treasury or fund, or predicting a price.

TITLE: ${input.title}
PUBLISHER: ${input.publisher}

SUMMARY:
${input.summary}

KEY POINTS:
${points}`;
}
