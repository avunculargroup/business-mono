// ============================================================
// Minute's copy rules, as data
// ============================================================
// Two lists, kept here so the code that checks them agrees with itself:
//
//   * COPY_LINT_RULES — the constructions the 2026-12-14 copy rewrite took
//     out. apps/client/lib/copy.test.ts fails the build on them in the app's
//     source; the Library drafting pipeline flags them in a draft.
//   * WORDS_TO_AVOID — the "Words to avoid" list in
//     .claude/skills/bts-design/references/naming.md, the words that imply
//     advice or outcomes, or are wrong for the audience.
//
// The drafting pipeline's check is advisory: a hit is shown to the founder
// beside the draft, the same as Lex's flags, and the founder decides.
// ============================================================

export interface CopyRule {
  name: string;
  pattern: RegExp;
}

export const COPY_LINT_RULES: readonly CopyRule[] = Object.freeze([
  { name: '"not X but Y"', pattern: /\b(?:not|\w+n't)\s[^.;:!?]{0,80}?\bbut\b/i },
  { name: '"rather than"', pattern: /\brather than\b/i },
  { name: '"nothing here is"', pattern: /\bnothing here(?: is|'s)\b/i },
  { name: 'talk of narrators', pattern: /\bnarrat(?:or|ors|ion|ions|ed|es|e|ing)\b/i },
  { name: 'talk of materiality floors', pattern: /\bmateriality floors?\b/i },
  { name: 'talk of series', pattern: /\bseries\b/i },
]);

export const WORDS_TO_AVOID: readonly CopyRule[] = Object.freeze([
  // Restricted by law (s923C).
  { name: '"financial adviser"', pattern: /\bfinancial advis[eo]rs?\b/i },
  { name: '"financial planner"', pattern: /\bfinancial planners?\b/i },
  // Imply advice or outcomes.
  { name: '"advice"', pattern: /\badvice\b/i },
  { name: '"advise"', pattern: /\badvis(?:e|es|ed|ing)\b/i },
  { name: '"recommend"', pattern: /\brecommend\w*/i },
  { name: '"should"', pattern: /\bshould\b/i },
  { name: '"best"', pattern: /\bbest\b/i },
  { name: '"top"', pattern: /\btop\b/i },
  { name: '"leading"', pattern: /\bleading\b/i },
  { name: '"optimal"', pattern: /\boptimal\w*/i },
  { name: '"guarantee"', pattern: /\bguarantee\w*/i },
  { name: '"proven"', pattern: /\bproven\b/i },
  { name: '"edge"', pattern: /\bedge\b/i },
  { name: '"alpha"', pattern: /\balpha\b/i },
  { name: '"outperform"', pattern: /\boutperform\w*/i },
  // Wrong for the audience.
  { name: '"crypto"', pattern: /\bcrypto\b/i },
  { name: '"coin"', pattern: /\bcoins?\b/i },
  { name: '"HODL"', pattern: /\bhodl\w*/i },
  { name: '"moon"', pattern: /\bmoon\w*/i },
  // House style.
  { name: 'an exclamation mark', pattern: /!(?!\[)/ },
]);

export interface CopyFlag {
  rule: string;
  match: string;
}

/**
 * Every rule a piece of copy breaks, once per rule, with the first words that
 * matched. Markdown is read as text: headings, bullets and emphasis carry no
 * rule of their own.
 */
export function checkMinuteCopy(text: string): CopyFlag[] {
  const flat = text.replace(/\s+/g, ' ');
  const flags: CopyFlag[] = [];
  for (const { name, pattern } of [...COPY_LINT_RULES, ...WORDS_TO_AVOID]) {
    const match = flat.match(pattern);
    if (match) flags.push({ rule: name, match: match[0] });
  }
  return flags;
}
