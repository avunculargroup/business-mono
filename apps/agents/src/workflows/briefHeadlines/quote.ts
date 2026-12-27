/**
 * The quote of the day: at most one line a named person said, taken word for
 * word from one of the day's published stories.
 *
 * Code finds the candidates and Lex only judges them, so a quote can never be
 * reworded: every candidate is a span copied out of the stored article text,
 * and Lex answers by index. Lex says who is speaking (the name must appear in
 * the article), whether the line stands on its own, and how it reads, with the
 * same classes as the headlines. Only a neutral line from a named person that
 * stands on its own is chosen. Anything less, or a failed call, is no quote:
 * fail closed, and the Brief looks as it did before quotes existed.
 */
import { z } from 'zod';
import { COMPLIANCE_CLASSES, type ComplianceClass } from './classify.js';

export const QUOTE_SCOPE_KEY = 'brief_headlines.quote';

/** A published story the quote may come from: neutral, not behind a paywall. */
export interface QuoteStory {
  newsItemId: string;
  title: string;
  publisher: string;
  body: string;
}

export interface QuoteCandidate {
  newsItemId: string;
  /** The words as the article has them, without the quote marks around them. */
  text: string;
  /** The article around the quote, for Lex to find the speaker in. */
  context: string;
}

const MIN_CHARS = 40;
const MAX_CHARS = 280;
const MIN_WORDS = 6;
const PER_STORY = 8;
const MAX_CANDIDATES = 30;
const CONTEXT_CHARS = 240;

// A quote that someone said, written, told or added: the verb sits within the
// surrounding text, before or after.
const SPEECH = /\b(said|says|told|tells|added|adds|wrote|writes|explained|noted|stated|argued|warned|commented|according to)\b/i;
// Markdown, links and table syntax: a span with any of these is page furniture
// or a citation, never speech.
const FURNITURE = /[[\]()<>|*#_\\]|https?:|www\./i;

/**
 * Every span in quote marks that could be a line someone said. The text is
 * the article's own, cut at the marks. A line that ends in a comma, as in
 * `"We are pleased," she said`, is kept and shown with a full stop instead.
 */
export function findQuoteCandidates(stories: QuoteStory[]): QuoteCandidate[] {
  const out: QuoteCandidate[] = [];
  for (const story of stories) {
    const seen = new Set<string>();
    let found = 0;
    const pattern = /[“"]([^“”"\n]{1,400})[”"]/g;
    for (const match of story.body.matchAll(pattern)) {
      if (found >= PER_STORY || out.length >= MAX_CANDIDATES) break;
      const inner = match[1]!.trim();
      if (!looksLikeSpeech(inner)) continue;
      const start = match.index ?? 0;
      const end = start + match[0].length;
      const before = story.body.slice(Math.max(0, start - CONTEXT_CHARS), start);
      const after = story.body.slice(end, end + CONTEXT_CHARS);
      if (!SPEECH.test(before.slice(-120)) && !SPEECH.test(after.slice(0, 120))) continue;
      const text = inner.endsWith(',') ? `${inner.slice(0, -1)}.` : inner;
      if (seen.has(text)) continue;
      seen.add(text);
      found += 1;
      out.push({
        newsItemId: story.newsItemId,
        text,
        context: `${before}${match[0]}${after}`.replace(/\s+/g, ' ').trim(),
      });
    }
    if (out.length >= MAX_CANDIDATES) break;
  }
  return out;
}

function looksLikeSpeech(inner: string): boolean {
  if (inner.length < MIN_CHARS || inner.length > MAX_CHARS) return false;
  if (FURNITURE.test(inner)) return false;
  if (!/^[A-Z]/.test(inner)) return false; // a part of a sentence starts mid-way
  if (!/[.!?,]$/.test(inner)) return false;
  return inner.split(/\s+/).length >= MIN_WORDS;
}

export const quoteVerdictsSchema = z.object({
  verdicts: z.array(
    z.object({
      index: z.number().int(),
      compliance_class: z.enum(COMPLIANCE_CLASSES),
      /** A named person said or wrote it: not a company, a document or the writer. */
      person_speaking: z.boolean(),
      speaker_name: z.string().max(80).optional(),
      speaker_role: z.string().max(120).optional(),
      /** Makes sense to a reader who has not read the article. */
      stands_alone: z.boolean(),
      notes: z.string().max(280).default(''),
    }),
  ),
  /** The index of the best line to show, or null when none is worth showing. */
  pick: z.number().int().nullable(),
});

export function buildQuotePrompt(candidates: QuoteCandidate[], stories: QuoteStory[]): string {
  const storyOf = new Map(stories.map((s) => [s.newsItemId, s]));
  const lines = candidates
    .map((c, i) => {
      const story = storyOf.get(c.newsItemId);
      return `${i}. From "${story?.title ?? ''}" (${story?.publisher ?? ''})\n   Line: "${c.text}"\n   Around it: ${c.context}`;
    })
    .join('\n\n');
  return `Each line below was copied word for word from a news story that will appear, attributed and unaltered, in a paid information service for Australian CFOs and SMSF trustees that gives no financial advice. One line a day may be shown as the "quote of the day", with the speaker's name and the story it came from.

For every index, judge the line as a reader would see it on its own:
- person_speaking: true only if a named person said or wrote it, as the text around it shows. False for a company or organisation statement, a document, report or paper title, a slogan, or the writer's own words.
- speaker_name: the person's name as the article gives it, in full where the article gives it in full. Leave it out when person_speaking is false.
- speaker_role: their role and organisation as the article gives them, short. Leave it out if the article gives none.
- stands_alone: true only if the line makes sense to someone who has not read the article.
- compliance_class: neutral (says what someone thinks or did), valuation_adjacent (predicts or implies a price direction, a target or a valuation call), advice_adjacent (tells the reader to buy, sell, hold or act), solvency_adjacent (claims or implies a named custodian, exchange or provider is failing or unsafe).
- notes: one short sentence for anything other than a neutral line from a named person that stands alone.

Then set pick to the index of the one line most worth a professional reader's minute: informative, about the story it came from, and neutral, from a named person, standing alone. Set pick to null when no line meets all of that. A day with no quote is fine.

Lines:
${lines}`;
}

export type QuoteVerdict = 'chosen' | 'passed' | 'withheld' | 'set_aside';

export interface QuoteDecision {
  candidate: QuoteCandidate;
  speakerName: string | null;
  speakerRole: string | null;
  complianceClass: ComplianceClass | null;
  notes: string | null;
  verdict: QuoteVerdict;
}

export const QUOTE_UNAVAILABLE = 'Not judged';

/**
 * Lex's answer applied to every candidate, by index. `chosen` is Lex's pick
 * when it passes every check, else the first candidate that does; at most one,
 * and none when Lex picked none.
 * A candidate Lex returned nothing valid for is set aside.
 */
export function decideQuotes(raw: unknown, candidates: QuoteCandidate[], stories: QuoteStory[]): QuoteDecision[] {
  const decisions: QuoteDecision[] = candidates.map((candidate) => ({
    candidate,
    speakerName: null,
    speakerRole: null,
    complianceClass: null,
    notes: QUOTE_UNAVAILABLE,
    verdict: 'set_aside',
  }));
  const parsed = quoteVerdictsSchema.safeParse(raw);
  if (!parsed.success) return decisions;

  const storyOf = new Map(stories.map((s) => [s.newsItemId, s]));
  const seen = new Set<number>();
  for (const v of parsed.data.verdicts) {
    if (v.index < 0 || v.index >= candidates.length || seen.has(v.index)) continue;
    seen.add(v.index);
    const candidate = candidates[v.index]!;
    const story = storyOf.get(candidate.newsItemId);
    const name = v.speaker_name?.trim() || null;
    const named = v.person_speaking && name !== null && story !== undefined && namedIn(name, story);
    const passes = named && v.stands_alone && v.compliance_class === 'neutral';
    decisions[v.index] = {
      candidate,
      speakerName: named ? name : null,
      speakerRole: named ? v.speaker_role?.trim() || null : null,
      complianceClass: v.compliance_class,
      notes: passes ? null : v.notes || reasonFor(v, named),
      verdict: passes ? 'passed' : v.compliance_class === 'neutral' ? 'set_aside' : 'withheld',
    };
  }

  // Lex picking none means none is worth showing. A pick that failed a check
  // falls to the first line that passed them all.
  const pick = parsed.data.pick;
  if (pick === null) return decisions;
  const chosen = decisions[pick]?.verdict === 'passed' ? pick : decisions.findIndex((d) => d.verdict === 'passed');
  if (chosen >= 0) decisions[chosen]!.verdict = 'chosen';
  return decisions;
}

/**
 * The name the article must carry: the whole name, or its last word as a
 * capitalised word of its own (an article often names "Jane Citizen" once,
 * then "Citizen said").
 */
function namedIn(name: string, story: QuoteStory): boolean {
  if (name.toLowerCase() === story.publisher.toLowerCase()) return false;
  if (story.body.toLowerCase().includes(name.toLowerCase())) return true;
  const surname = name.split(/\s+/).pop() ?? '';
  if (surname.length < 3 || !/^[A-Z]/.test(surname)) return false;
  return new RegExp(`\\b${surname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(story.body);
}

function reasonFor(v: z.infer<typeof quoteVerdictsSchema>['verdicts'][number], named: boolean): string {
  if (!named) return 'No named person the article names';
  if (!v.stands_alone) return 'Needs the article around it';
  return '';
}
