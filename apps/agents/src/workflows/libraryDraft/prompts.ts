// Prompts and pure helpers for the Library drafting pipeline. Kept apart from
// index.ts so they can be tested without a model or a database.

import { COPY_LINT_RULES, WORDS_TO_AVOID } from '@platform/shared';

/** The most of one source the model reads. Regulator guidance pages are long. */
export const MAX_SOURCE_CHARS = 15_000;

export type ClientType = 'corporate' | 'smsf' | 'both';

export interface DraftSection {
  key: string;
  title: string;
  clientType: ClientType;
}

export interface ReadSource {
  url: string;
  title: string;
  markdown: string;
}

const READER: Record<ClientType, string> = {
  smsf: 'SMSF trustees, who run their own fund and are personally responsible for it',
  corporate: 'CFOs, finance teams and directors of Australian companies',
  both: 'SMSF trustees and the finance teams and boards of Australian companies',
};

/** Lowercase letters, numbers and hyphens, from a title. Pure. */
export function slugify(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
  return slug || 'library-entry';
}

/** The words an entry may run to. The prompt asks for 200 to 450. */
export const MIN_ENTRY_WORDS = 120;
export const MAX_ENTRY_WORDS = 800;

/**
 * Why a body is not a Library entry, or null when it is one. An entry has at
 * least one "## " heading and stays near the length the prompt asks for. The
 * first run's failures were Charlie's working notes ("Let me start by
 * searching…") and a 2,500-word walk through his own steps; both fail here,
 * and a founder never sees them. Pure.
 */
export function draftShapeProblem(body: string): string | null {
  const words = body.split(/\s+/).filter(Boolean).length;
  if (!/^## \S/m.test(body)) return 'no section headings';
  if (words < MIN_ENTRY_WORDS) return `${words} words, too short`;
  if (words > MAX_ENTRY_WORDS) return `${words} words, too long`;
  if (/^(?:let me|i'll|i will|alright|step \d)/im.test(body)) return 'working notes in the body';
  return null;
}

/** Number the sources so the draft can be checked against them. Pure. */
export function buildSourcesBlock(sources: ReadSource[]): string {
  return sources
    .map((source, i) => {
      const text = source.markdown.trim();
      const body = text.length > MAX_SOURCE_CHARS ? `${text.slice(0, MAX_SOURCE_CHARS)}\n[…cut]` : text;
      return `[${i + 1}] ${source.title}\n${source.url}\n\n${body}`;
    })
    .join('\n\n---\n\n');
}

function ruleNames(): string {
  return [...COPY_LINT_RULES, ...WORDS_TO_AVOID].map((rule) => rule.name).join(', ');
}

export function buildDraftPrompt(input: {
  section: DraftSection;
  title: string;
  scope: string;
  sources: ReadSource[];
  existingTitles: string[];
}): string {
  const existing = input.existingTitles.length
    ? input.existingTitles.map((t) => `- ${t}`).join('\n')
    : '- (none yet)';

  return `Draft one entry for Minute's Library.

Minute is Bitcoin Treasury Solutions' reference app. The Library is general education: it explains how the rules, standards and practices work. It never tells a reader what to do with their own fund or company, and it makes no claim about price or returns. BTS gives no financial advice and holds no AFS licence.

## The entry
Section: ${input.section.title}
Read by: ${READER[input.section.clientType]}
Working title: ${input.title}
What to cover: ${input.scope}

Entries already in this section (do not repeat them):
${existing}

## Write only from the sources
Every fact in the entry comes from the numbered sources below. Do not add facts, figures, dates or section numbers from memory. If the sources do not cover part of the brief, leave that part out. Never invent a citation.

## Shape
- Open with one or two plain sentences that say what the entry covers. No heading above them.
- Then two to five sections under "## " headings, each a short paragraph or a few "- " bullets.
- 200 to 450 words in all.
- Describe obligations in the third person: "trustees must", "the auditor will ask for", "the standard requires". Never address the reader as "you".
- Australian English. Bitcoin capitalised for the network, lowercase for the unit. No exclamation marks.
- Plain words. Name a rule the way the source names it, such as "SIS Regulations reg 4.09".

## Copy rules
Do not use any of these: ${ruleNames()}.
Where a regulator's own defined term is one of these words (the ATO says "crypto asset"), use bitcoin unless the term itself is the point.

## Return
Answer only with the three fields below, straight away. Do not search, save or log anything, and do not describe your steps: the body is the entry itself.
- title: the entry's title, in sentence case.
- body: the markdown body.
- regulatory_references: each act, regulation, standard or regulator guidance the body relies on, named as the sources name it, such as "SIS Act 1993 s 62 (sole purpose test)" or "ATO: SMSFs investing in crypto assets". Only ones the sources name.

## Sources
${buildSourcesBlock(input.sources)}`;
}

export function buildDraftLexPrompt(input: {
  section: DraftSection;
  title: string;
  body: string;
}): string {
  const trustee =
    input.section.clientType === 'smsf'
      ? `\n\nThis entry is read by SMSF trustees. Read it more strictly than you would for a CFO: an individual is more likely to take a general fact as a statement about their own fund. Flag anything that tells a trustee what their fund should hold, implies a holding suits them, or reads as a step they ought to take.`
      : '';

  return `Review this Minute Library entry for advice risk.

A Library entry is general education about rules, standards and practice. It passes when it explains how something works and what the rules require, in the third person, without telling the reader what to do, predicting a price or implying an outcome.${trustee}

SECTION: ${input.section.title}
TITLE: ${input.title}

BODY:
${input.body}`;
}
