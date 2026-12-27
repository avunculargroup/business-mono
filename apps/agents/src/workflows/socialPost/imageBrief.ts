import { z } from 'zod';
import {
  MAX_BRIEF_CONCEPTS,
  MIN_BRIEF_CONCEPTS,
  lintHeadline,
  readStoredBrief,
  type ConceptReview,
  type ImageBrief as SharedImageBrief,
  type Layout,
} from '@platform/shared';
import type { StoryCandidate } from './select.js';

// The image brief: the only part of an image an LLM decides. It names the
// post's hook (its most specific phrase), reads the post for its tension, then
// proposes six concepts about that hook, each a familiar symbol everyone
// already knows with one visible twist, and a layout. It never writes the
// prompt the image model receives (buildImagePrompt does).
//
// The bar is the half-second phone test: someone scrolling past at about 350px
// recognises the symbol and gets the twist without reading the post.
//   v1.0  a familiar symbol, no twist ("Twenty years" became an hourglass): bland.
//   v1.1  no familiar symbols, a half-drawn pencil concept: obscure, it needed
//         a caption, and nobody in a feed reads the caption.
//   v1.2  both: a symbol everyone knows, changed in one way.
//
// The pure linter (lintImageBrief, in @platform/shared) drops flagged concepts
// before a render is paid for; if none survive, one re-brief carries the flags,
// then skip. Never a loop: the same shape as the AI-tell gate.
//
// Then a text-only reviewer (the editor) scores the clean concepts, and
// rankConcepts shortlists the top three to render. Judging an idea costs a
// fraction of a cent; a render costs cents. The reviewer is acted on: when
// fewer than three ideas pass, one re-brief carries its notes, and any slot
// still empty is filled with the best-scoring rejected idea. When the reviewer
// itself fails, the shortlist is the brief's own order.
//
// Headline cards (2026-11-20): the brief also writes three short headlines,
// lintHeadline drops any that fail, and the same review picks one (no extra
// call). With a headline beside it, the picture needs only to be recognised
// and feel right; the words carry the meaning.

/** Each concept field's stored limit, in characters. Enforced in code, never by the model's schema. */
export const CONCEPT_LIMITS = { tension: 200, symbol: 200, twist: 200, subject: 200, alt_text: 300 } as const;
export const HOOK_LIMIT = 120;
/** At most this many headlines are kept from a brief, best first. */
export const MAX_HEADLINES = 3;
/** A headline is lint-limited to 48 characters; this only bounds what is stored. */
export const HEADLINE_LIMIT = 120;
/** A kicker is lint-limited to 24 characters; this only bounds what is stored. */
export const KICKER_LIMIT = 60;
export const SKIP_REASON_LIMIT = 200;

/** The contract for one concept: what is stored and rendered. */
const conceptSchema = z.object({
  tension: z.string().max(CONCEPT_LIMITS.tension),
  symbol: z.string().max(CONCEPT_LIMITS.symbol), // a familiar, instantly recognisable object
  twist: z.string().max(CONCEPT_LIMITS.twist), // the one visible change that ties it to the post
  subject: z.string().max(CONCEPT_LIMITS.subject), // the symbol with its twist, as it will be drawn
  layout: z.string(), // validated against active layouts by the linter
  alt_text: z.string().max(CONCEPT_LIMITS.alt_text),
});

/** One concept as the model may return it: the same fields, no length limits. */
const lenientConceptSchema = z.object({
  tension: z.string(),
  symbol: z.string(),
  twist: z.string(),
  subject: z.string(),
  layout: z.string(),
  alt_text: z.string(),
});

/**
 * What the model is asked to return: the brief's fields and types, with no
 * length limits and no limit on the number of concepts. Any schema failure in
 * structured output costs the whole brief, so one over-long twist or a seventh
 * concept must not be one; normaliseBrief enforces the limits in code instead.
 * (2026-11-10: a brief came back as "Brief generation failed." after 85
 * seconds, most likely on one field over its limit.)
 */
export const imageBriefOutputSchema = z.object({
  skip: z.boolean(),
  skip_reason: z.string().nullable(),
  hook: z.string(), // the post's most specific, concrete phrase
  headlines: z.array(z.string()), // three short headlines for the card, best first
  kicker: z.string(), // the post's subject in one to three plain words, for readers
  concepts: z.array(lenientConceptSchema),
});

/**
 * The brief's contract: limits on every field, and a non-skip brief proposes
 * exactly MIN_BRIEF_CONCEPTS concepts; a skip proposes none. normaliseBrief's
 * output meets the limits; a short brief is still reviewed as it is.
 */
export const imageBriefSchema = z
  .object({
    skip: z.boolean(),
    skip_reason: z.string().max(SKIP_REASON_LIMIT).nullable(),
    hook: z.string().max(HOOK_LIMIT),
    headlines: z.array(z.string().max(HEADLINE_LIMIT)).max(MAX_HEADLINES),
    kicker: z.string().max(KICKER_LIMIT),
    concepts: z.array(conceptSchema).max(MAX_BRIEF_CONCEPTS),
  })
  .superRefine((brief, ctx) => {
    if (!brief.skip && brief.concepts.length < MIN_BRIEF_CONCEPTS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['concepts'],
        message: `A brief that does not skip proposes ${MIN_BRIEF_CONCEPTS} concepts; this one has ${brief.concepts.length}.`,
      });
    }
  });
export type ImageBrief = z.infer<typeof imageBriefSchema>;
export type ImageConcept = z.infer<typeof conceptSchema>;
// The schema and the shared interface must describe the same shape: a drift
// fails typecheck here rather than at render time.
const _sameShape: [ImageBrief, SharedImageBrief] extends [SharedImageBrief, ImageBrief] ? true : never = true;
void _sameShape;

export { lintImageBrief, lintImageConcept, imageBriefRewriteInstruction } from '@platform/shared';

/** Cut text to at most `max` characters, at the last word boundary when there is a sensible one. Pure. */
export function truncateWords(text: string, max: number): string {
  const t = text.trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  // The cut already ends a word when the next character is a space.
  if (/\s/.test(t[max]!)) return cut.replace(/[\s,;:–—-]+$/u, '').trimEnd();
  const space = cut.lastIndexOf(' ');
  const atWord = space >= max * 0.5 ? cut.slice(0, space) : cut;
  return atWord.replace(/[\s,;:–—-]+$/u, '').trimEnd();
}

/** Zod issues as "path: message" pairs, joined. Paths and messages only: never the model's text. */
export function summariseIssues(error: z.ZodError, max = 300): string {
  const text = error.issues.map((i) => `${i.path.join('.') || 'root'}: ${i.message}`).join('; ');
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * The model's text as JSON; undefined when no JSON object can be found in it.
 *
 * Tolerates a fenced code block, a `<think>` block, and prose before or after
 * the object. Mastra's own parse already tries a fence and the last balanced
 * object, but it tracks string quotes from the very start of the text, so one
 * stray `"` in prose ahead of the JSON can hide the object from it. That is
 * the likeliest way the 26 Dec 2026 morning run lost both briefs (its text was
 * not kept, so it is not confirmed). This scan starts afresh at each `{`
 * instead, and keeps the longest span that parses.
 */
export function parseModelJson(text: string | undefined | null): unknown {
  if (!text?.trim()) return undefined;
  const cleaned = text.replace(/<think>[\s\S]*?<\/think>/gi, '');
  const fenced = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/i.exec(cleaned);
  try {
    return JSON.parse(fenced ? fenced[1]! : cleaned);
  } catch {
    return findJsonObject(cleaned);
  }
}

/** The end index (inclusive) of the object that opens at `start`, or -1 when it never closes. */
function closingBrace(text: string, start: number): number {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return i;
  }
  return -1;
}

function findJsonObject(text: string): unknown {
  let best: { value: unknown; length: number } | undefined;
  for (let start = text.indexOf('{'); start !== -1; start = text.indexOf('{', start + 1)) {
    const end = closingBrace(text, start);
    if (end === -1) continue;
    try {
      const value: unknown = JSON.parse(text.slice(start, end + 1));
      const length = end + 1 - start;
      if (value && typeof value === 'object' && (!best || length > best.length)) best = { value, length };
      // Objects nested inside this one are shorter by definition: skip past it.
      start = end;
    } catch {
      // Not JSON from here: try the next brace.
    }
  }
  return best?.value;
}

/**
 * The shape of output that did not parse, for the failure record: its length,
 * how it opens and whether it holds a brace at all. Never any of its words.
 */
export function describeUnparsedText(text: string | undefined | null, reasoningChars?: number | null): string {
  const t = text ?? '';
  if (!t.trim()) {
    return reasoningChars ? `output was empty (${reasoningChars} chars of reasoning only)` : 'output was empty';
  }
  const head = t.trimStart();
  const opens = head.startsWith('{')
    ? 'opens with {'
    : head.startsWith('```')
      ? 'opens with a code fence'
      : /^<think>/i.test(head)
        ? 'opens with a think block'
        : 'opens with prose';
  const braces = t.includes('{') ? (t.includes('}') ? 'has braces' : 'never closes a brace') : 'no braces';
  return `output was not valid JSON (${t.length} chars, ${opens}, ${braces})`;
}

const briefShellSchema = z.object({
  skip: z.boolean(),
  skip_reason: z.string().nullable().optional(),
  hook: z.string().optional(),
  headlines: z.array(z.unknown()).optional(),
  kicker: z.unknown().optional(),
  concepts: z.array(z.unknown()).optional(),
});

export type NormalisedBrief =
  | {
      ok: true;
      brief: ImageBrief;
      /** Concepts dropped because a field was missing or the wrong type. */
      dropped: number;
      /** Concepts beyond MAX_BRIEF_CONCEPTS, discarded. */
      excess: number;
      /** Fields cut to their limit, as "concept 2 twist" or "hook". */
      truncated: string[];
    }
  | { ok: false; detail: string };

/**
 * Turn whatever the model returned into a brief that meets the contract's
 * limits. Pure. Strings are cut at a word boundary to their limit, concepts
 * past six are discarded, and a concept with a missing or mistyped field is
 * dropped on its own instead of failing the brief. Only a response with no
 * boolean `skip` (or not an object at all) fails. A skip passes through.
 */
export function normaliseBrief(raw: unknown): NormalisedBrief {
  const shell = briefShellSchema.safeParse(raw);
  if (!shell.success) return { ok: false, detail: summariseIssues(shell.error) };
  const truncated: string[] = [];
  const cut = (value: string, max: number, label: string) => {
    const out = truncateWords(value, max);
    if (out !== value.trim()) truncated.push(label);
    return out;
  };
  const { skip } = shell.data;
  const skipReason = shell.data.skip_reason == null ? null : cut(shell.data.skip_reason, SKIP_REASON_LIMIT, 'skip_reason');
  const hook = cut(shell.data.hook ?? '', HOOK_LIMIT, 'hook');
  if (skip) {
    return { ok: true, brief: { skip, skip_reason: skipReason, hook, headlines: [], kicker: '', concepts: [] }, dropped: 0, excess: 0, truncated };
  }
  // Headlines are lenient too: non-strings and blanks dropped, at most three kept.
  const headlines = (shell.data.headlines ?? [])
    .filter((h): h is string => typeof h === 'string' && h.trim().length > 0)
    .slice(0, MAX_HEADLINES)
    .map((h, i) => cut(h, HEADLINE_LIMIT, `headline ${i + 1}`));
  // A missing or mistyped kicker is no kicker, never a failed brief.
  const kicker = typeof shell.data.kicker === 'string' ? cut(shell.data.kicker, KICKER_LIMIT, 'kicker') : '';
  const rawConcepts = shell.data.concepts ?? [];
  const concepts: ImageConcept[] = [];
  let dropped = 0;
  for (const item of rawConcepts) {
    const parsed = lenientConceptSchema.safeParse(item);
    if (!parsed.success) {
      dropped++;
      continue;
    }
    if (concepts.length >= MAX_BRIEF_CONCEPTS) continue;
    const n = concepts.length + 1;
    const c = parsed.data;
    concepts.push({
      tension: cut(c.tension, CONCEPT_LIMITS.tension, `concept ${n} tension`),
      symbol: cut(c.symbol, CONCEPT_LIMITS.symbol, `concept ${n} symbol`),
      twist: cut(c.twist, CONCEPT_LIMITS.twist, `concept ${n} twist`),
      subject: cut(c.subject, CONCEPT_LIMITS.subject, `concept ${n} subject`),
      layout: c.layout.trim(),
      alt_text: cut(c.alt_text, CONCEPT_LIMITS.alt_text, `concept ${n} alt_text`),
    });
  }
  const excess = Math.max(0, rawConcepts.length - dropped - MAX_BRIEF_CONCEPTS);
  return { ok: true, brief: { skip, skip_reason: skipReason, hook, headlines, kicker, concepts }, dropped, excess, truncated };
}

/** At most this many concepts are rendered per run: the reviewer's shortlist. */
export const MAX_CANDIDATES = 3;

/** How many recent runs the brief is shown, to avoid repeating itself. */
export const RECENT_RUNS = 5;

export interface ImageHistory {
  /**
   * Symbols of recent runs' selected images, most recent first. Rows made
   * before v1.2 have no symbol; their subject stands in.
   */
  symbols: string[];
  /** Layouts of recent runs' selected images, most recent first. v1.0 rows have none. */
  layouts: string[];
  /** Hooks of recent runs, most recent first. Rows made before the reviewer have none. */
  hooks: string[];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

/**
 * What recent runs looked like, from their selected images, most recent first.
 * One run writes a row per platform crop and a set of candidate groups, so
 * rows are deduped by candidate set, falling back to generation group for rows
 * made before sets existed. Reads every stored brief shape and tolerates a
 * null/non-array read (degrades to no history).
 */
export function recentImageHistory(rows: unknown, maxRuns = RECENT_RUNS): ImageHistory {
  const history: ImageHistory = { symbols: [], layouts: [], hooks: [] };
  if (!Array.isArray(rows)) return history;
  const seenRuns = new Set<string>();
  for (const r of rows as Row[]) {
    if (r?.is_selected === false) continue;
    const run =
      (typeof r?.candidate_set_id === 'string' && r.candidate_set_id) ||
      (typeof r?.generation_group_id === 'string' && r.generation_group_id) ||
      null;
    if (run) {
      if (seenRuns.has(run)) continue;
      seenRuns.add(run);
    }
    const brief = readStoredBrief(r?.image_brief);
    if (!brief) continue;
    const symbol = brief.symbol ?? brief.subject;
    if (symbol) history.symbols.push(symbol);
    if (brief.layout) history.layouts.push(brief.layout);
    if (brief.hook) history.hooks.push(brief.hook);
    if (seenRuns.size >= maxRuns) break;
  }
  return history;
}

/** Lower-case words only, for comparing hooks. */
function hookKey(hook: string): string {
  return hook.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * Whether a hook repeats a recent one: the same after normalising, or one
 * contained in the other ("measuring stick" and "the measuring stick moved").
 * Visibility only: a repeat is logged, never blocked. Pure.
 */
export function hookRepeats(hook: string, recent: string[]): boolean {
  const key = hookKey(hook);
  if (!key) return false;
  return recent.some((r) => {
    const other = hookKey(r);
    return other.length > 0 && (key === other || key.includes(other) || other.includes(key));
  });
}

/** The layout the last two runs both used, which the next run may not use a third time. */
export function layoutToRest(history: ImageHistory): string | null {
  const [a, b] = history.layouts;
  return a && a === b ? a : null;
}

export interface ImageBriefPromptParams {
  /** Absent when a regenerate cannot find the run's story; the post carries the brief alone. */
  story?: Pick<StoryCandidate, 'title' | 'summary' | 'key_points'> | null;
  form?: string | null;
  /** The persisted post copy the image sits beside (LinkedIn, else X). */
  postCopy: string;
  layouts: Layout[];
  history: ImageHistory;
  /** The canon's prohibited terms, so the brief avoids them before the linter has to. */
  prohibitedTerms: string[];
  /** Linter flags from a first attempt, for the single re-brief. */
  rewriteInstruction?: string | null;
  /** The reviewer's notes on rejected concepts, for the single reviewer-driven re-brief. */
  reviewerInstruction?: string | null;
}

export function buildImageBriefPrompt(p: ImageBriefPromptParams): string {
  const layoutList = p.layouts.map((l) => `- ${l.key} (${l.label}): ${l.description}`).join('\n');
  const story = p.story
    ? `## The story behind it
${p.story.title}
${p.story.summary}
Key points:
${p.story.key_points.length > 0 ? p.story.key_points.map((k) => `- ${k}`).join('\n') : '(none)'}

`
    : '';
  const form = p.form ? ` (form: ${p.form.replace(/_/g, ' ')})` : '';

  const historyLines: string[] = [];
  if (p.history.symbols.length > 0) {
    historyLines.push(`Recent images used: ${p.history.symbols.join('; ')}. Do not use any of these symbols again.`);
  }
  const rest = layoutToRest(p.history);
  if (rest) {
    historyLines.push(`The last two images both used the ${rest} layout. Do not use ${rest} in any concept.`);
  }
  if (p.history.hooks.length > 0) {
    historyLines.push(`Recent hooks, don't reuse them or their central noun: ${p.history.hooks.join('; ')}.`);
  }
  const history = historyLines.length > 0 ? `\n\n## Recent images\n${historyLines.join('\n')}` : '';
  const avoid =
    p.prohibitedTerms.length > 0 ? `\n- Never use these, anywhere: ${p.prohibitedTerms.join(', ')}.` : '';
  const rewrite = p.rewriteInstruction
    ? `\n\n## Re-brief: none of your concepts could be used, for these reasons\n${p.rewriteInstruction}`
    : '';
  const reviewer = p.reviewerInstruction
    ? `\n\n## Re-brief: a reviewer rejected these concepts\n${p.reviewerInstruction}`
    : '';

  return `Propose an image to sit beside a founder's social post. You are not writing an image prompt: the house style (a bold two-colour linocut), palette and prohibitions are fixed elsewhere. Your job is to find the idea worth printing.

## The post${form}
${p.postCopy}

${story}## The half-second test
The image is seen at phone size by someone scrolling past, beside a short headline. With a headline beside it, the picture does not need to explain. It needs to be **recognised in half a second and feel right**. Prefer one strong everyday object or scene from the post's world, shown plainly. A twist is welcome when it's simple and visible, never a fable that needs decoding.

## First, the hook
hook: the single most specific, concrete phrase in the post. It is the thing a reader would quote back, not the topic: "capital buffers", not "regulation"; "Twenty years", not "US debt". Prefer a noun phrase. Copy it from the post.

The hook tells you what the post is about. It is not a word puzzle. Show what the hook **means** in the post: the situation, the feeling, the consequence.

Prefer the literal and concrete: an everyday object or scene from the situation the post describes. A pun is welcome only when it works on the whole idea of the phrase and is obvious at a glance. Never draw one word split off from a phrase: 'sheet' from 'balance sheet' or 'level' from 'confidence level' is a riddle, not a picture.

## Then the headlines
headlines: three options for a short headline printed beside the picture. Each one says the post's point in **three to six words**, so that someone who sees only the card gets it.
- Write it as a plain statement or a short question, in sentence case, ending with a full stop or a question mark.
- Use only facts and figures that appear **word for word** in the post. A figure not in the post is invented.
- It states, never advises. No advice, recommend, should, best, guarantee, outperform, and no exclamation marks.
- Australian English. Bitcoin with a capital B for the network, lowercase for the unit.
- Examples, from real posts:
  - "Discipline beats conviction."
  - "Direction isn't seaworthiness."
  - "Confidence just hit −15."
  - "Who moved the measuring stick?"
Put the best first.

## Then the kicker
kicker: the subject of the post in **one to three plain words**, as a reader would name it. It is printed in small capitals above the headline. It is not a section name, a category or a slogan. Write it in sentence case, letters only: no numbers or symbols, and never the company's name.
- Examples:
  - "Bitcoin security"
  - "Business confidence"
  - "Interest rates"
  - "Company treasuries"
  - "Digital asset rules"
  - "Real wages"
  - "Self-custody"

## Then work it out in this order, for each concept
1. tension: the surprising or uneasy idea in this post, in one sentence. Not its topic.
2. symbol: an object, place or tool everyone already knows. Instant recognition matters more than originality.
3. twist: one change to the symbol that ties it to the hook and the tension. One change only. It must be visible in the picture, not explained in words.
4. subject: one sentence describing the symbol with its twist, as it will be printed. One big subject.
5. layout: exactly one key from this list:
${layoutList}
6. alt_text: what the image shows, for a screen reader, plainly, under 300 characters. Describe the picture, not the post's argument.

Then test each concept: would someone scrolling past at phone size recognise the symbol and get the twist without reading the post? If not, pick a simpler symbol.

The twist is a visible physical state, never a moment in time. "About to", "not yet", "paused", "poised", "mid-stroke" and "waiting" cannot be seen in a still image. Half-finished is fine when the half can be seen: half the pitch lined, half the shelf full.

Physics: if the twist involves weight, balance, light, motion or water, describe it so it reads correctly. A weighted pan sits lower; light comes from its source; water finds its level.

## Examples
- Weak, a symbol with no twist: "Twenty years" became an hourglass. True, but it says nothing.
- Weak, no symbol: a half-drawn bridge pier for a regulator's consultation paper. It needs explaining.
- Weak, the topic and not the hook: "capital buffers" became a balance scale. It says "regulation", and this one had the weighted pan sitting higher.
- Weak, the topic and not the hook: "capital buffers" became a closed farm gate.
- Weak, generic writing and a pause nobody can see: "the playbook" became a fountain pen lifted mid-stroke.
- Weak, a pun on one word of the phrase: "balance sheets" became a warped baking tray. It reads as a bent tray, and the news (confidence falling, orders drying up) is missing entirely.
- Strong, literal: "writing the playbook" became a coach's whiteboard on a sideline, half covered in plays, the other half blank.
- Strong, literal: "the logistics of staying safe" became a giant key strapped to a furniture hand truck.
- Strong, literal: "clarity's coming" became a lighthouse throwing one solid gold beam through fog.
- Strong, a pun on the whole idea: "capital buffers" became a heavy railway buffer stop. "Buffer" is the idea of the phrase, not a fragment of it.

## Rules
- Return exactly six concepts with six different symbols, using at least two different layouts. Exactly six, no more. Breadth matters more than polish: a reviewer will shortlist them.
- Keep it short: tension, symbol, twist and subject in 25 words or fewer each, and alt_text in 40 words or fewer. Short fields make better briefs.
- Draw the six from at least four different domains (sport, home, nature, transport, building, kitchen, travel and so on), at most two from any one domain.
- At least three of the six concepts show the post's situation literally: the thing, the place or the moment it describes, as one strong everyday object or scene.
- At most one of the six concepts may show something broken, damaged, snapped, cracked, rusted, cut, leaking or failing. Bad news doesn't need a broken object.
- No symbol whose meaning depends on writing or letters: pens writing, type, documents, signs, newspapers, seals, books shown open. A closed book is fine.
- No text, letters, numbers or figures anywhere in the picture. Images cannot carry them.
- No coins, currency symbols, charts, arrows or anything that implies a price going up or down. No people's faces.${avoid}
- Keep the bottom-right corner of the picture empty.
- If the post has no honest visual, set skip = true with a short skip_reason, an empty hook, no headlines, an empty kicker and no concepts. Skipping is a good outcome, not a failure.${history}${rewrite}${reviewer}`;
}

// ── The reviewer: shortlist before any render is paid for ──────────────────────

const scoreSchema = z.number().int().min(1).max(5);

export const critiqueSchema = z.object({
  scores: z.array(
    z.object({
      index: z.number().int(), // the concept's number in the prompt, from 1
      recognisable: scoreSchema, // symbol recognised in half a second at phone size
      twist_visible: scoreSchema, // the twist is in the picture, not in words
      on_hook: scoreSchema, // about the hook, not the general topic
      physics_ok: z.boolean(),
      needs_text: z.boolean(), // the picture needs visible letters, numbers or writing to read
      note: z.string().max(160),
    }),
  ),
  // The headline the reviewer chose, by its number in the prompt (1–3), or
  // null for none. Optional, so a review that leaves it out still ranks.
  headline: z.object({ index: z.number().int(), note: z.string() }).nullable().optional(),
});
export type Critique = z.infer<typeof critiqueSchema>;
export type ConceptScore = Critique['scores'][number];

export interface ImageCriticPromptParams {
  postCopy: string;
  hook: string;
  /** Lint-clean concepts, in brief order; numbered from 1 in the prompt. */
  concepts: ImageConcept[];
  /** Lint-clean headlines, best first; numbered from 1. None: the headline question is not asked. */
  headlines?: string[];
}

export function buildImageCriticPrompt(p: ImageCriticPromptParams): string {
  const list = p.concepts
    .map(
      (c, i) => `${i + 1}. Symbol: ${c.symbol}
   Twist: ${c.twist}
   Subject: ${c.subject}`,
    )
    .join('\n');
  const headlines = p.headlines ?? [];
  const headlineBlock =
    headlines.length > 0
      ? `

## The headlines
One is printed beside the picture.
${headlines.map((h, i) => `${i + 1}. ${h}`).join('\n')}

Choose the headline (1–${headlines.length}) that says the post's point most clearly at a glance, is true to the post, and states rather than advises. Return headline null if none is good enough. Set headline.index to its number above and give a one-line note.`
      : `

Return headline null: there are no headlines to choose from.`;
  return `You review image ideas for a founder's social post before any are printed. Each idea will be a bold two-colour linocut seen at phone size by someone scrolling past. Be strict: most ideas should not score well, and a polite middle score helps nobody.

## The post
${p.postCopy}

## The hook
${p.hook || '(none given: judge on_hook against the post\'s most specific phrase)'}

## The ideas
${list}

## Score every idea, 1 to 5
- recognisable: would someone recognise the symbol in half a second at phone size?
- twist_visible: is the twist in the picture itself, not in words or a caption? A plain symbol with no twist scores 1.
- on_hook: does the picture show what the post is about (its situation, feeling or consequence), so that someone who has just read the post gets the link instantly? A picture of the general topic scores 1. A pun on one word split off from a phrase scores 2 or less, however clever.
- physics_ok: false if the picture would get weight, balance, light, motion or water visibly wrong.
- needs_text: true if the picture needs visible letters, numbers or writing to read.
- note: one short line on the idea's strength or flaw, under 160 characters.

Return one entry per idea, with index set to the idea's number above.

## Calibration
- A balance scale with the weighted pan sitting higher, for "capital buffers": recognisable 5, twist_visible 1, on_hook 1, physics_ok false. It says "regulation", and the weighted pan should sit lower.
- A closed farm gate, for "capital buffers": recognisable 5, twist_visible 1, on_hook 1, physics_ok true. A picture of the topic.
- A heavy railway buffer stop in gold, a black rail running straight into it, for "capital buffers": recognisable 5, twist_visible 4, on_hook 5, physics_ok true. It works because "buffer" is the whole idea of the phrase, not one word split off from it.
- A warped baking tray for 'balance sheets': recognisable 4, twist_visible 3, on_hook 1. A pun on one word; it reads as a bent tray.
- A coach's whiteboard half covered in plays for 'writing the playbook': recognisable 5, twist_visible 5, on_hook 5. Literal, and obvious in half a second.
- A twist that is a moment in time ("about to", "paused", "poised") scores 2 or less on twist_visible: a still image cannot show it.${headlineBlock}`;
}

// ── Headlines: lint, then the reviewer's choice ──────────────────────────────

export interface LintedHeadline {
  text: string;
  flags: string[];
}

/** Every headline with its lint flags, in brief order. Pure. */
export function lintHeadlines(headlines: string[], postCopy: string): LintedHeadline[] {
  return headlines.map((text) => ({ text, flags: lintHeadline(text, postCopy).flags }));
}

export type HeadlineChoiceSource = 'reviewer' | 'first_clean' | 'none';

export interface HeadlineChoice {
  /** The chosen headline, or null for an image-only card. */
  headline: string | null;
  source: HeadlineChoiceSource;
  /** The reviewer's note on its choice, when it made a valid one. */
  note: string | null;
}

/**
 * Which headline goes on the card. Pure. The reviewer's choice when its index
 * names one of the clean headlines; otherwise the first clean one; otherwise
 * none, and the run renders an image-only card.
 */
export function chooseHeadline(clean: string[], critique: Pick<Critique, 'headline'> | null): HeadlineChoice {
  const pick = critique?.headline;
  if (pick && Number.isInteger(pick.index) && pick.index >= 1 && pick.index <= clean.length) {
    return { headline: clean[pick.index - 1]!, source: 'reviewer', note: pick.note?.trim() || null };
  }
  if (clean.length > 0) return { headline: clean[0]!, source: 'first_clean', note: null };
  return { headline: null, source: 'none', note: null };
}

export interface RankedConcept {
  concept: ImageConcept;
  /** recognisable + twist_visible + on_hook; null when unscored or on a fallback. */
  total: number | null;
  /** 1 for the top pick. */
  rank: number;
  /** The reviewer's scores, when it scored this concept and the ranking did not fall back. */
  score: ConceptScore | null;
  /** A rejected concept rendered because too few passed. */
  filled: boolean;
}

export interface Ranking {
  /** Survivors first, best first; then, if too few survived, the best soft rejects. */
  ranked: RankedConcept[];
  /** Concepts the filter rejected, by their 1-based number; empty on a fallback. */
  dropped: Array<{ index: number; reason: string }>;
  /** How many concepts passed the filter (not counting fills). */
  passed: number;
  /** True when the reviewer's output could not be used: the ranking is the brief's order. */
  fallback: boolean;
}

/**
 * Why a critique cannot be ranked on, or null when it can. The same conditions
 * as rankConcepts' fallback, spelled out for the run's record. Out-of-range
 * indices are the likeliest cause in round two: the reviewer has just seen
 * round one's numbering and may carry on from it.
 */
export function critiqueProblem(critique: unknown, count: number): string | null {
  if (critique === null || critique === undefined) return 'no critique returned';
  const parsed = critiqueSchema.safeParse(critique);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return `malformed critique: ${issue?.path.join('.') || 'root'} ${issue?.message ?? ''}`.trim();
  }
  if (parsed.data.scores.length === 0) return 'no scores returned';
  const seen = new Set<number>();
  const outside: number[] = [];
  const twice: number[] = [];
  for (const s of parsed.data.scores) {
    if (s.index < 1 || s.index > count) outside.push(s.index);
    else if (seen.has(s.index)) twice.push(s.index);
    seen.add(s.index);
  }
  const problems = [
    outside.length > 0 ? `indices outside 1–${count}: ${outside.join(', ')}` : null,
    twice.length > 0 ? `scored twice: ${[...new Set(twice)].join(', ')}` : null,
  ].filter(Boolean);
  return problems.length > 0 ? problems.join('; ') : null;
}

/** Faults no score can outweigh: such a concept fills a slot only when every concept has one. */
function hardFault(s: ConceptScore): string | null {
  if (!s.physics_ok) return 'physics reads wrong';
  if (s.needs_text) return 'needs visible text to read';
  return null;
}

/** Why the filter rejects a scored concept, or null to keep it. */
function dropReason(s: ConceptScore): string | null {
  const hard = hardFault(s);
  if (hard) return hard;
  const low = (['recognisable', 'twist_visible', 'on_hook'] as const).filter((k) => s[k] <= 2);
  return low.length > 0 ? `scored 2 or less on ${low.join(', ')}` : null;
}

const totalOf = (s: ConceptScore) => s.recognisable + s.twist_visible + s.on_hook;

/**
 * Shortlist the concepts to render from the reviewer's scores. Pure.
 * Rejects a concept with physics_ok false, needs_text true or any score of 2
 * or less. Survivors are ordered by total (brief order breaks ties), unscored
 * ones after every scored one, and the top `max` taken. If fewer than `max`
 * survive, the remaining slots are filled with the highest-total soft rejects
 * (never a physics or needs-text fault while anything else is left; when every
 * concept has one, the highest-total of those, so a run always renders). Only a
 * missing or malformed critique falls back to the brief's own order.
 */
export function rankConcepts(concepts: ImageConcept[], critique: Critique | null, max = MAX_CANDIDATES): Ranking {
  const fallback = (): Ranking => ({
    ranked: concepts.slice(0, max).map((concept, i) => ({ concept, total: null, rank: i + 1, score: null, filled: false })),
    dropped: [],
    passed: 0,
    fallback: true,
  });
  const parsed = critiqueSchema.safeParse(critique);
  if (!parsed.success || parsed.data.scores.length === 0) return fallback();
  const byIndex = new Map<number, ConceptScore>();
  for (const s of parsed.data.scores) {
    // An index outside the list, or scored twice, means the reviewer lost track.
    if (s.index < 1 || s.index > concepts.length || byIndex.has(s.index)) return fallback();
    byIndex.set(s.index, s);
  }

  type Entry = { concept: ImageConcept; order: number; score: ConceptScore | null; total: number | null };
  const dropped: Ranking['dropped'] = [];
  const passed: Entry[] = [];
  const softRejects: Entry[] = [];
  const hardRejects: Entry[] = [];
  concepts.forEach((concept, i) => {
    const score = byIndex.get(i + 1) ?? null;
    const entry = { concept, order: i, score, total: score ? totalOf(score) : null };
    const reason = score ? dropReason(score) : null;
    if (!reason) {
      passed.push(entry);
      return;
    }
    dropped.push({ index: i + 1, reason });
    if (score && !hardFault(score)) softRejects.push(entry);
    else if (score) hardRejects.push(entry);
  });

  const byTotal = (a: Entry, b: Entry) => {
    if (a.total === null || b.total === null) {
      if (a.total !== b.total) return a.total === null ? 1 : -1;
      return a.order - b.order;
    }
    return b.total - a.total || a.order - b.order;
  };
  passed.sort(byTotal);
  softRejects.sort(byTotal);
  hardRejects.sort(byTotal);
  // A hard fault never fills a slot while anything else can; only when every
  // concept has one does the best of them render, so a run always has an image.
  const fills = passed.length + softRejects.length > 0 ? softRejects : hardRejects;
  const picks = [
    ...passed.slice(0, max).map((e) => ({ ...e, filled: false })),
    ...fills.slice(0, Math.max(0, max - passed.length)).map((e) => ({ ...e, filled: true })),
  ];
  return {
    ranked: picks.map((e, i) => ({ concept: e.concept, total: e.total, rank: i + 1, score: e.score, filled: e.filled })),
    dropped,
    passed: passed.length,
    fallback: false,
  };
}

/** The review to store beside a rendered concept, or null when it was unscored or the ranking fell back. */
export function storedReview(r: RankedConcept): ConceptReview | null {
  if (!r.score) return null;
  const { recognisable, twist_visible, on_hook, physics_ok, needs_text, note } = r.score;
  return { recognisable, twist_visible, on_hook, physics_ok, needs_text, note, total: r.total, rank: r.rank };
}

export interface RejectedConcept {
  symbol: string;
  note: string;
  scores: Pick<ConceptScore, 'recognisable' | 'twist_visible' | 'on_hook' | 'physics_ok' | 'needs_text'>;
}

/** What a rejected concept fell down on most: a hard fault, else its lowest score. */
function weakest(scores: RejectedConcept['scores']): string {
  if (!scores.physics_ok) return 'physics reads wrong';
  if (scores.needs_text) return 'needs visible text';
  const dims = [
    ['recognisable', scores.recognisable],
    ['twist_visible', scores.twist_visible],
    ['on_hook', scores.on_hook],
  ] as const;
  const [name, value] = dims.reduce((lo, d) => (d[1] < lo[1] ? d : lo));
  return `lowest: ${name} ${value}`;
}

/**
 * The single reviewer-driven re-brief: each rejected symbol with the
 * reviewer's note and what it fell down on, the symbols already tried (never
 * to be reused), and a push to other domains, since a rejected set usually
 * shares one. Pure.
 */
export function reviewerRewriteInstruction(rejected: RejectedConcept[], tried: string[] = []): string {
  const lines = rejected.map((r) => `- ${r.symbol}: ${r.note || 'no note'} (${weakest(r.scores)})`);
  const all = [...new Set([...tried, ...rejected.map((r) => r.symbol)])];
  return [
    ...lines,
    `Do not reuse any of these symbols: ${all.join('; ')}.`,
    "Start the new concepts from the post's literal situation before looking for metaphors.",
    'Find symbols from different domains than these: if they were all tools of one trade, look to sport, home, nature, transport, building, kitchen or travel instead.',
  ].join('\n');
}

/**
 * Lex prompt for the alt text alone. Alt text never carries a disclaimer, so no
 * keys are offered: the only question is whether it editorialises.
 */
export function buildAltTextLexPrompt(altText: string): string {
  return `Classify this image alt text for financial-advice risk. You are advisory — you never block; your verdict is data the founder reviews.

Alt text should only describe what an image shows. It must not editorialise, imply returns, or recommend anything.

## The alt text
${altText}

## Classify (exactly one)
- educational — plainly describes the picture; no claim, no recommendation.
- general_advice — implies an outcome, a direction for a price, or an action a reader could take.
- personal_opinion — reads as a personal recommendation or a founder's individual take.

Alt text never carries a disclaimer: set needs_disclaimer = false and disclaimer_key = null.

## Rationale
Give a one-breath rationale naming the specific phrase that moved your verdict. Do not rewrite the alt text.`;
}

/**
 * Lex prompt for a card's headline. Advisory, like the alt text: the headline
 * sits beside the post, so the question is whether it reads as a statement of
 * fact or as advice. A headline never carries a disclaimer.
 */
export function buildHeadlineLexPrompt(headline: string): string {
  return `Classify this social image headline for financial-advice risk. You are advisory — you never block; your verdict is data the founder reviews.

A headline is printed beside the image. It should state a fact or ask a question from the post. It must not imply returns, a direction for a price, or an action a reader should take.

## The headline
${headline}

## Classify (exactly one)
- educational — states a fact or asks a question; no claim about outcomes, no recommendation.
- general_advice — implies an outcome, a direction for a price, or an action a reader could take.
- personal_opinion — reads as a personal recommendation or a founder's individual take.

A headline never carries a disclaimer: set needs_disclaimer = false and disclaimer_key = null.

## Rationale
Give a one-breath rationale naming the specific phrase that moved your verdict. Do not rewrite the headline.`;
}
