/**
 * Plain checks on an issue's prose, from Chris's read of the 26 December 2026
 * issue (29 Dec 2026). Each one found a habit the prompts alone hadn't stopped:
 *
 *   - stock phrases ("That is not a typo", "has left the building")
 *   - a dash in most paragraphs
 *   - three stories closing on the same "For Australian businesses weighing…" line
 *   - headings in Title Case beside headings in sentence case
 *   - figures that no source behind the story gives
 *
 * The drafting step sends a story that trips one back to Charlie once, by
 * name; the editor sees the rest; figures no source gives are listed for the
 * director at review. Pure, so it is unit-tested.
 */

/** Phrases that read as filler or cliché in BTS's voice, matched case-insensitively. */
export const STOCK_PHRASES: Array<{ label: string; pattern: RegExp }> = [
  { label: 'that is not a typo', pattern: /\b(that|this) (is|'s) not a typo\b/i },
  { label: 'has left the building', pattern: /\bha(s|ve) left the building\b/i },
  { label: 'battening down', pattern: /\bbatten(ing)? down\b/i },
  { label: 'make no mistake', pattern: /\bmake no mistake\b/i },
  { label: 'it is worth noting', pattern: /\b(it is|it's|is) worth noting\b/i },
  { label: 'at the end of the day', pattern: /\bat the end of the day\b/i },
  { label: 'elephant in the room', pattern: /\belephant in the room\b/i },
  { label: 'game changer', pattern: /\bgame[- ]?changer\b/i },
  { label: "here's the thing", pattern: /\bhere'?s the thing\b/i },
  { label: 'buckle up', pattern: /\bbuckle up\b/i },
  { label: 'only time will tell', pattern: /\bonly time will tell\b/i },
  { label: 'the writing is on the wall', pattern: /\bwriting is on the wall\b/i },
  { label: 'in a nutshell', pattern: /\bin a nutshell\b/i },
  { label: "let's dive in", pattern: /\blet'?s (dive|dig) in\b/i },
  { label: 'a sign of the times', pattern: /\bsign of the times\b/i },
  { label: "let's make sense of", pattern: /\blet'?s make sense of\b/i },
  // A paragraph of its own that only says the trend goes on.
  { label: '"The … continues." as a closing line', pattern: /(^|\n)\s*The [a-z]+(?: [a-z]+)? continues\.\s*($|\n)/i },
];

/** The stock phrases a piece of prose uses, by label. */
export function stockPhrases(text: string): string[] {
  return STOCK_PHRASES.filter((p) => p.pattern.test(text)).map((p) => p.label);
}

/** A story's dashes, em or spaced en, that a reader sees as asides. Ranges like 4.00–4.25% don't count. */
export function dashCount(text: string): number {
  return (text.match(/—|\s–\s/g) ?? []).length;
}

/** At most one aside dash in a story. */
export const MAX_DASHES = 1;

/** The story's last paragraph, links and blank lines aside. */
export function closingParagraph(body: string): string {
  const paras = body
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p && !/^further reading/i.test(p));
  return paras[paras.length - 1] ?? '';
}

/** A closing that talks to the reader as a type ("For Australian businesses weighing…", "For anyone holding…"). */
export function formulaicClose(body: string): boolean {
  const last = closingParagraph(body);
  return /^(for|if you(?:'re| are)?) (australian|anyone|any|cfos?|smsf|businesses|treasur|investors|holders|readers)/i.test(last);
}

/** How a closing starts, for comparing stories: its first four words, lower case. */
function closingLead(body: string): string {
  return closingParagraph(body)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4)
    .join(' ');
}

/**
 * The stories whose closing starts like an earlier story's, by id, in issue
 * order. The first of each pair keeps its ending; the later ones need a new one.
 */
export function sharedClosings(stories: Array<{ story_id: string; body: string }>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of stories) {
    const lead = closingLead(s.body);
    if (lead.split(' ').length < 3) continue;
    if (seen.has(lead)) out.push(s.story_id);
    else seen.add(lead);
  }
  return out;
}

const SMALL_WORDS = new Set([
  'a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into', 'of', 'on', 'or', 'over', 'the', 'to', 'up', 'with', 'vs',
]);

/** Whether a heading is in Title Case: most of its longer words start with a capital. */
export function isTitleCase(title: string): boolean {
  const words = title.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w) && w.length > 3);
  if (words.length < 2) return false;
  const capped = words.slice(1).filter((w) => /^[A-Z]/.test(w)).length;
  return capped / Math.max(1, words.length - 1) >= 0.6;
}

/**
 * A Title Case heading in sentence case, keeping the capitals of names: a word
 * stays capitalised when the story writes it with a capital mid-sentence
 * ("Strategy", "Australia's", "ASIC"), and acronyms and words with digits keep
 * theirs. A heading already in sentence case comes back as it was.
 */
export function sentenceCaseTitle(title: string, body: string): string {
  const trimmed = title.trim();
  if (!isTitleCase(trimmed)) return trimmed;
  const names = new Set<string>();
  // Capitalised words that follow a lower-case word or comma in the body: names, not sentence starts.
  for (const m of body.matchAll(/(?:[a-z,;:]\s+)([A-Z][\w'’]*)/g)) names.add(m[1]!.replace(/[’']s$/, ''));
  const words = trimmed.split(/(\s+)/);
  let first = true;
  return words
    .map((w) => {
      if (/^\s+$/.test(w) || w === '') return w;
      if (first) {
        first = false;
        return w;
      }
      const core = w.replace(/^[^\w]+|[^\w'’]+$/g, '');
      const stem = core.replace(/[’']s$/, '');
      if (!core || /\d/.test(core) || core === core.toUpperCase() || names.has(stem)) return w;
      // After a colon a new clause starts, but sentence case keeps it lower.
      return SMALL_WORDS.has(core.toLowerCase()) || /^[A-Z][a-z'’-]*$/.test(core) ? w.toLowerCase() : w;
    })
    .join('');
}

/** A figure as written ("US$45,000", "4.00–4.25%", "1.56 million") and its digits for matching. */
const FIGURE = /(?:US\$|A\$|AU\$|\$|€|£)?\d[\d,]*(?:\.\d+)?(?:\s?[–-]\s?\d[\d,]*(?:\.\d+)?)?(?:\s?(?:%|per cent|percent|×|x\b|billion|million|trillion|bn|m\b|k\b))?/g;

function digitsOf(figure: string): string[] {
  return (figure.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((d) => d.replace(/,/g, ''));
}

/** Whether a number is too ordinary to check: years, and small counts with no unit. */
function ordinary(figure: string): boolean {
  const digits = digitsOf(figure);
  if (digits.length === 0) return true;
  const n = Number(digits[0]);
  const hasUnit = /[$€£%×]|billion|million|trillion|per ?cent|\bbn\b|\bm\b|\bk\b|x\b/i.test(figure);
  if (!hasUnit && digits.length === 1 && Number.isInteger(n) && n >= 1900 && n <= 2100) return true;
  if (!hasUnit && digits.length === 1 && n < 100) return true;
  return false;
}

/**
 * The figures in a story that its sources don't give, as written in the story:
 * each one's numbers must all appear in the sources (commas ignored). A figure
 * the story worked out itself (a sum, a ratio) shows here too, which is right:
 * the director should see where a number came from.
 */
export function uncheckedFigures(body: string, sources: string): string[] {
  const haystack = sources.replace(/,/g, '');
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of body.matchAll(FIGURE)) {
    const figure = m[0].trim();
    if (!figure || ordinary(figure) || seen.has(figure)) continue;
    seen.add(figure);
    const missing = digitsOf(figure).some((d) => !new RegExp(`(^|[^\\d.])${d.replace('.', '\\.')}($|[^\\d])`).test(haystack));
    if (missing) out.push(figure);
  }
  return out;
}

/** What a draft needs fixing, for one targeted rewrite by Charlie. Empty when it's clean. */
export function draftFixes(body: string): string[] {
  const fixes: string[] = [];
  for (const phrase of stockPhrases(body)) fixes.push(`Cut the stock phrase "${phrase}" and say the thing plainly.`);
  const dashes = dashCount(body);
  if (dashes > MAX_DASHES) fixes.push(`Use at most ${MAX_DASHES} dash for an aside; it has ${dashes}. Use full stops, commas or brackets instead.`);
  if (formulaicClose(body)) {
    fixes.push(
      'End on the story\'s own last point, not a line addressed to a type of reader ("For Australian businesses weighing…", "For anyone holding…").',
    );
  }
  return fixes;
}
