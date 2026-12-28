import { randomUUID } from 'node:crypto';
import { supabase } from '@platform/db';
import {
  MIN_BRIEF_CONCEPTS,
  cardAspectRatio,
  headlineAltText,
  isBrokenConcept,
  lintKicker,
  planCandidateSelection,
  typographicQuotes,
  type CandidateRow,
  type CardType,
  type ConceptReview,
  type SocialPostImageOutcome,
} from '@platform/shared';
import { resolveImageModelId, stepRequestContext } from '../../config/model.js';
import { charlie } from '../../agents/contentCreator/index.js';
import { lex } from '../../agents/compliance/index.js';
import { editor } from '../../agents/editorial/index.js';
import { generateImage, MAX_REFERENCE_IMAGES } from '../../lib/openrouterImage.js';
import { lexVerdictSchema, type LexVerdict, type Platform } from '../variant/schemas.js';
import {
  MAX_CANDIDATES,
  buildAltTextLexPrompt,
  buildHeadlineLexPrompt,
  chooseHeadline,
  hookRepeats,
  lintHeadlines,
  buildImageBriefPrompt,
  buildImageCriticPrompt,
  critiqueProblem,
  critiqueSchema,
  imageBriefRewriteInstruction,
  imageBriefOutputSchema,
  lintImageBrief,
  normaliseBrief,
  parseModelJson,
  describeUnparsedText,
  rankConcepts,
  recentImageHistory,
  reviewerRewriteInstruction,
  storedReview,
  type Critique,
  type ImageBrief,
  type Ranking,
  type ImageBriefPromptParams,
  type ImageConcept,
  type HeadlineChoice,
  type LintedHeadline,
} from './imageBrief.js';
import { activeLayouts, buildImagePrompt, toBrandVisual, type BrandVisual } from './imagePrompt.js';
import {
  DEFAULT_PAPER_HEX,
  corners,
  legibility,
  type Rgb,
  stripBars,
  type BarDetection,
  composePlatformImage,
  correctPaper,
  platformCrop,
  toPngMaster,
  type PaperCorrection,
  type PlatformCrop,
} from './imageCompose.js';
import { cardLayout, composeHeadlineCard, composeSquareImageOnly, fitCardHeadline, loadCardFonts } from './headlineCard.js';
import type { StoryCandidate } from './select.js';
import { createLogger } from '../../lib/logger.js';

const log = createLogger('social-post-image');

// Step 5b of social_post_from_news: image candidates for the run, shared by the
// LinkedIn and X drafts. Best-effort end to end — it runs after both drafts are
// persisted, never throws, and nothing here can change the run's status.
//
//   load canon + recent symbols/layouts → brief (LLM: the hook, up to six concepts)
//   → lint per concept (one re-brief if none are clean, then skip)
//   → review (editor, text only) → rank; if fewer than three pass, one
//     re-brief carrying the reviewer's notes → review → rank both rounds
//     together → the top three, best first (best soft rejects fill any gap)
//   → card type, before any render: a headline card (square art) when the
//     review chose a lint-clean headline that fits, else image-only (16:9)
//   → for each shortlisted concept, in parallel:
//       buildImagePrompt (pure) → render (OpenRouter) → paper correction
//       → compose each platform card + mark + upload (headline card: art flush
//         right, headline set by code; image-only: crop) → Lex on alt text and
//         headline (advisory) → content_images rows
//   → select the lowest successful candidate (the reviewer's top pick when it
//     rendered); the founder can pick another
//
// Each rendered concept is its own generation group; the groups of one run share
// a candidate set. Selection is per run, not per platform: LinkedIn and X always
// show the same image. Spec: docs/features/social-post-image/feature-spec.md

// content_images' and brand_visual's newer columns are cast past the generated
// types at this boundary, as the rest of the social post workflow does.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

const BUCKET = 'platform-files';
const RENDER_SCOPE = 'social_post.image_render';
/** Five runs, each up to three candidate groups across two platforms. */
const HISTORY_ROWS = 40;
export { MAX_CANDIDATES };
const ANCHOR_URL_TTL_S = 60 * 60;
/** Email links: 7 days. If it expires, the alt text shows and Review still works. */
const EMAIL_URL_TTL_S = 7 * 24 * 60 * 60;

export interface PersistedPost {
  contentItemId: string;
  platform: Platform;
}

export interface ImageStepParams {
  accountIds: string[];
  story: Pick<StoryCandidate, 'id' | 'title' | 'summary' | 'key_points'> & Partial<Pick<StoryCandidate, 'category'>>;
  form: string;
  /** Persisted copy the image sits beside (LinkedIn, else X). */
  postCopy: string;
  posts: PersistedPost[];
  /** platform_specs.image_specs per platform, for the crop sizes. */
  imageSpecs: Map<Platform, unknown>;
}

export interface EmailImage {
  url: string;
  altText: string;
  /** Other candidates the founder can pick from in Review. */
  moreOptions: number;
}

export interface ImageStepResult {
  outcome: SocialPostImageOutcome;
  /** Signed URL + alt text of the selected image per content item, for the founder email. */
  images: Map<string, EmailImage>;
}

/** How a brief call went, recorded on the run so a failure can be diagnosed from the database. */
export interface BriefAttemptMeta {
  duration_ms: number;
  /** 'stop', or 'length' when the output hit the token limit. */
  finish_reason: string | null;
  output_tokens: number | null;
}

export interface BriefFailure extends BriefAttemptMeta {
  /**
   * schema: the output did not parse into a brief (zod paths in detail);
   * truncated: the output stopped at the token limit mid-JSON;
   * exception: the call itself failed.
   */
  kind: 'schema' | 'truncated' | 'exception';
  /** Zod issue paths and messages, or the error message. Never the model's output. */
  detail: string;
}

export type BriefResult = ({ ok: true; brief: ImageBrief } & BriefAttemptMeta) | ({ ok: false } & BriefFailure);

/**
 * Ask Charlie for a brief. A technical failure is reported as one, never as a
 * skip: only the model's own `skip: true` means "no honest visual".
 *
 * The model is given the lenient output schema with errorStrategy 'warn', so a
 * validation failure leaves `object` undefined and the raw JSON in `text`;
 * normaliseBrief then enforces the limits in code, dropping a malformed
 * concept rather than the brief.
 */
/** How much of an unreadable brief's text the log keeps. */
const BRIEF_PREVIEW_CHARS = 4000;

export async function generateBrief(prompt: string): Promise<BriefResult> {
  const started = Date.now();
  try {
    // No tools: the prompt is the whole input. Charlie's agent carries research
    // and logging tools, and with them on he called log_activity with his
    // concepts instead of answering (26 and 27 Dec 2026: finish reason
    // tool-calls, no JSON in the text). Same fix as Rex's newsletter shortlist.
    const response = await charlie.generate([{ role: 'user', content: prompt }], {
      requestContext: stepRequestContext('social_post.image_brief'),
      toolChoice: 'none',
      structuredOutput: { schema: imageBriefOutputSchema, errorStrategy: 'warn' },
    });
    const meta: BriefAttemptMeta = {
      duration_ms: Date.now() - started,
      finish_reason: typeof response.finishReason === 'string' ? response.finishReason : null,
      output_tokens: typeof response.usage?.outputTokens === 'number' ? response.usage.outputTokens : null,
    };
    const raw = response.object ?? parseModelJson(response.text);
    const truncated = meta.finish_reason === 'length';
    if (raw === undefined) {
      const reasoningChars = typeof response.reasoningText === 'string' ? response.reasoningText.length : null;
      // The answer itself goes to the log only, never to the activity row, so
      // the next unreadable brief can be read in Railway.
      log.warn(
        {
          finishReason: meta.finish_reason,
          outputTokens: meta.output_tokens,
          answer: typeof response.text === 'string' ? response.text.slice(0, BRIEF_PREVIEW_CHARS) : undefined,
        },
        'image brief unreadable',
      );
      return truncated
        ? { ok: false, kind: 'truncated', detail: `output stopped at the token limit (${meta.output_tokens ?? '?'} tokens)`, ...meta }
        : { ok: false, kind: 'schema', detail: describeUnparsedText(response.text, reasoningChars), ...meta };
    }
    const normalised = normaliseBrief(raw);
    if (!normalised.ok) {
      return truncated
        ? { ok: false, kind: 'truncated', detail: `output stopped at the token limit; ${normalised.detail}`, ...meta }
        : { ok: false, kind: 'schema', detail: normalised.detail, ...meta };
    }
    const { brief, dropped, excess, truncated: cut } = normalised;
    if (dropped > 0 || excess > 0 || cut.length > 0) {
      log.info({ dropped, excess, truncated: cut }, 'brief normalised');
    }
    if (!brief.skip && brief.concepts.length < MIN_BRIEF_CONCEPTS) {
      log.info({ count: brief.concepts.length }, 'brief returned fewer concepts than asked');
    }
    return { ok: true, brief, ...meta };
  } catch (err) {
    return {
      ok: false,
      kind: 'exception',
      detail: (err instanceof Error ? err.message : String(err)).slice(0, 300),
      duration_ms: Date.now() - started,
      finish_reason: null,
      output_tokens: null,
    };
  }
}

/**
 * Attempts at one brief. Three since 26 Dec 2026, when two in a row came back
 * as unreadable text and the morning's posts went out with no image: text
 * costs a fraction of a cent, and a missing image costs the post.
 */
export const MAX_BRIEF_ATTEMPTS = 3;

/**
 * One brief, retried on a technical failure with the same prompt, up to
 * MAX_BRIEF_ATTEMPTS in all. Never more. Each failure is logged once.
 */
async function briefWithRetry(prompt: string): Promise<{ brief: ImageBrief } | { failed: BriefFailure[] }> {
  const failures: BriefFailure[] = [];
  for (let attempt = 1; attempt <= MAX_BRIEF_ATTEMPTS; attempt++) {
    const result = await generateBrief(prompt);
    if (result.ok) return { brief: result.brief };
    const { ok: _ok, ...failure } = result;
    log.warn({ kind: failure.kind, detail: failure.detail, attempt }, 'image brief failed');
    failures.push(failure);
  }
  return { failed: failures };
}

/**
 * The editor scores the lint-clean concepts. Advisory: any failure returns
 * null, and rankConcepts falls back to the brief's own order.
 */
export async function generateCritique(prompt: string): Promise<Critique | null> {
  try {
    const response = await editor.generate([{ role: 'user', content: prompt }], {
      requestContext: stepRequestContext('social_post.image_critic'),
      structuredOutput: { schema: critiqueSchema, errorStrategy: 'fallback', fallbackValue: null },
    });
    return response.object ? critiqueSchema.parse(response.object) : null;
  } catch (err) {
    log.warn({ err }, 'image idea review failed');
    return null;
  }
}

export async function classifyAltText(altText: string): Promise<LexVerdict> {
  const fallback: LexVerdict = {
    classification: 'general_advice',
    needs_disclaimer: false,
    disclaimer_key: null,
    rationale: 'Alt-text compliance check unavailable — flagged for review (fail-safe).',
  };
  try {
    const response = await lex.generate([{ role: 'user', content: buildAltTextLexPrompt(altText) }], {
      requestContext: stepRequestContext('social_post.compliance_check'),
      structuredOutput: { schema: lexVerdictSchema, errorStrategy: 'fallback', fallbackValue: fallback },
    });
    return lexVerdictSchema.parse(response.object ?? fallback);
  } catch (err) {
    log.warn({ err }, 'alt-text compliance check failed');
    return fallback;
  }
}

/**
 * Lex on a card's headline. Advisory, like the alt text: it never blocks, and
 * a failure is the same fail-safe verdict, shown to the founder as a chip.
 */
export async function classifyHeadline(headline: string): Promise<LexVerdict> {
  const fallback: LexVerdict = {
    classification: 'general_advice',
    needs_disclaimer: false,
    disclaimer_key: null,
    rationale: 'Headline compliance check unavailable — flagged for review (fail-safe).',
  };
  try {
    const response = await lex.generate([{ role: 'user', content: buildHeadlineLexPrompt(headline) }], {
      requestContext: stepRequestContext('social_post.compliance_check'),
      structuredOutput: { schema: lexVerdictSchema, errorStrategy: 'fallback', fallbackValue: fallback },
    });
    return lexVerdictSchema.parse(response.object ?? fallback);
  } catch (err) {
    log.warn({ err }, 'headline compliance check failed');
    return fallback;
  }
}

/** A Lex verdict as content_images stores it (alt_text_verdict, headline_verdict). */
export function storedVerdict(verdict: LexVerdict) {
  return {
    classification: verdict.classification,
    needs_disclaimer: false,
    rationale: verdict.rationale,
    checked_at: new Date().toISOString(),
  };
}

// ── Card type: decided before the render, because it sets the art's aspect ──

/** What a run renders: a headline card (square art, the type set by code) or the image-only 16:9 card. */
export type CardPlan =
  | { type: 'headline'; headline: string; kicker: string | null }
  | { type: 'image_only'; reason: string };

/**
 * The card a run renders. A headline card needs the canon's cards on, a
 * headline, the bundled fonts, and the headline to fit every platform's card
 * at the minimum size within the line limit; a headline that does not fit
 * gives way to the next one in `headlines`. Anything else is image-only. Never
 * throws: a font failure is a reason, logged, not an error.
 */
export function planCard(
  canon: BrandVisual,
  headlines: Array<string | null>,
  kicker: string | null,
  crops: PlatformCrop[],
): CardPlan {
  if (!canon.card.enabled) return { type: 'image_only', reason: 'headline cards are turned off in the canon' };
  const candidates = [...new Set(headlines.filter((h): h is string => typeof h === 'string' && h.trim().length > 0))];
  if (candidates.length === 0) return { type: 'image_only', reason: 'no lint-clean headline' };
  let fonts;
  try {
    fonts = loadCardFonts();
  } catch (err) {
    log.error({ err }, 'card fonts failed to load — image-only card');
    return { type: 'image_only', reason: `fonts failed to load: ${summariseError(err)}` };
  }
  for (const candidate of candidates) {
    const headline = typographicQuotes(candidate.trim());
    const fits = crops.every((crop) =>
      fitCardHeadline(headline, cardLayout(crop.platform, canon.card, { width: crop.width, height: crop.height }), fonts) !== null,
    );
    if (fits) return { type: 'headline', headline, kicker: canon.card.kicker ? kicker : null };
  }
  return { type: 'image_only', reason: 'no headline fits the card at the minimum size' };
}

/** Each post's platform crop, from its platform_specs. */
export function cropsFor(posts: PersistedPost[], imageSpecs: Map<Platform, unknown>): PlatformCrop[] {
  return posts.map((p) => platformCrop(p.platform, imageSpecs.get(p.platform)));
}

/** The stored master's file name: the unmarked art a recompose rebuilds from. */
export function masterFileName(aspectRatio: string): string {
  return aspectRatio === '1:1' ? 'master-1x1.png' : 'master-16x9.png';
}

export async function loadCanon(): Promise<BrandVisual | null> {
  const { data, error } = await db
    .from('brand_visual')
    .select('*')
    .eq('is_active', true)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`brand_visual read failed: ${error.message}`);
  return data ? toBrandVisual(data) : null;
}

export async function loadImageHistory(accountIds: string[]) {
  const { data, error } = await db
    .from('content_images')
    .select('candidate_set_id, generation_group_id, image_brief, is_selected, created_at, content_items!inner(social_account_id)')
    .eq('source', 'ai_generated')
    .in('content_items.social_account_id', accountIds)
    .order('created_at', { ascending: false })
    .limit(HISTORY_ROWS);
  if (error) {
    log.warn({ error: error.message }, 'image history read failed');
    return recentImageHistory([]);
  }
  return recentImageHistory(data);
}

/** Never throws: a missing URL only drops a reference image or an email preview. */
async function signedUrl(path: string, ttlSeconds: number): Promise<string | null> {
  try {
    const { data, error } = await db.storage.from(BUCKET).createSignedUrl(path, ttlSeconds);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl as string;
  } catch (err) {
    log.warn({ err, path }, 'signed URL failed');
    return null;
  }
}

async function removeObjects(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  try {
    await db.storage.from(BUCKET).remove(paths);
  } catch (err) {
    log.warn({ err }, 'cleanup of uploaded image objects failed');
  }
}

export async function logActivity(rows: Array<Record<string, unknown>>): Promise<void> {
  try {
    const { error } = await db.from('agent_activity').insert(rows);
    if (error) log.warn({ error: error.message }, 'image agent_activity insert failed');
  } catch (err) {
    log.warn({ err }, 'image agent_activity insert threw');
  }
}

function summariseError(err: unknown): string {
  return (err instanceof Error ? err.message : String(err)).slice(0, 300);
}

export interface RenderParams {
  canon: BrandVisual;
  /** A concept that has already passed lintImageConcept. */
  concept: ImageConcept;
  posts: PersistedPost[];
  imageSpecs: Map<Platform, unknown>;
  triggerType: 'scheduled' | 'manual';
  candidateSetId: string;
  candidateIndex: number;
  /** The run's review: stored with the concept and logged on its activity. Absent for a founder's own brief. */
  review?: { hook: string; concept: ConceptReview | null; log: ReviewLog; headlines?: HeadlineReview };
  /** The card to compose. Absent: image-only, as before headline cards. */
  card?: CardPlan;
}

/** The headlines a brief wrote and which one the review chose, for the run's activity row. */
export interface HeadlineReview {
  /** Every headline the brief wrote, with its lint flags. */
  headlines: LintedHeadline[];
  choice: HeadlineChoice;
  /** The hook repeats one of the last few runs'. Visibility only. */
  hook_repeat: boolean;
  /** The brief's kicker when it passes lintKicker, else null: no kicker, never a category. */
  kicker: string | null;
  /** lintKicker's flags on what the brief wrote (empty when clean or when it wrote none). */
  kicker_flags: string[];
}

/** Every concept the reviewer saw and what became of it, for the run's activity rows. */
export interface ReviewLog {
  hook: string;
  /** True when the reviewer's output was unusable and the brief's order was rendered. */
  review_fallback: boolean;
  /** 2 when the reviewer's notes drove a second brief whose review was ranked. */
  review_rounds: 1 | 2;
  /** What the reviewer-driven second round did, every run. */
  round_two: RoundTwoRecord;
  concepts: Array<{
    /** Across both rounds, from 1. */
    index: number;
    round: 1 | 2;
    symbol: string;
    recognisable: number | null;
    twist_visible: number | null;
    on_hook: number | null;
    physics_ok: boolean | null;
    needs_text: boolean | null;
    note: string | null;
    total: number | null;
    rank: number | null;
    outcome: 'shortlisted' | 'dropped' | 'not_shortlisted';
    reason: string | null;
    /** Rendered although the filter rejected it, because too few passed. */
    filled_from_rejected: boolean;
  }>;
}

/**
 * The second round's outcome, recorded on every run so a "review_rounds: 1"
 * can be explained: it was not needed, or it was tried and fell short, and why.
 * Visibility only: selection is unchanged.
 */
export interface RoundTwoRecord {
  status: 'not_needed' | 'ran' | 'brief_skipped' | 'brief_failed' | 'no_fresh_concepts' | 'critique_unusable';
  reason?: string;
  /** Concepts the second brief returned, before lint and de-duplication. */
  concepts_returned?: number;
  /** Of those, how many were lint-clean and new. */
  fresh_clean?: number;
  /** Status 'brief_failed': both attempts at the second brief. */
  brief_attempts?: BriefFailure[];
}

/** What briefConcepts hands the renderer alongside the shortlisted concepts. */
export interface BriefReview {
  hook: string;
  /** Aligned with the shortlisted concepts: each one's stored review. */
  reviews: Array<ConceptReview | null>;
  log: ReviewLog;
  headlines: HeadlineReview;
}

export type RenderResult =
  | {
      ok: true;
      groupId: string;
      candidateIndex: number;
      layout: string;
      altText: string;
      cardType: CardType;
      costUsd: number | null;
      cropPaths: Map<string, string>;
      paper: PaperCorrection;
      bars: BarDetection;
      coverage: number;
    }
  | {
      ok: false;
      candidateIndex: number;
      layout: string;
      reason: string;
      /** Set when a quality check (bars, legibility) dropped a render that did come back. */
      rejected?: { reason: string; coverage: number | null; corners?: CornerRecord };
    };

/** The four corner samples (top-left, top-right, bottom-left, bottom-right) and their palette distances. */
export interface CornerRecord {
  samples: Rgb[];
  distances: number[];
}

/** A render the quality checks dropped: not persisted, recorded on the run's activity. */
class CandidateRejected extends Error {
  constructor(
    readonly reason: string,
    readonly coverage: number | null,
    readonly corners?: CornerRecord,
  ) {
    super(reason);
  }
}

/** The palette's paper colour, which the paper correction aims for. */
function paperHex(canon: BrandVisual): string {
  return canon.palette.find((p) => p.role.toLowerCase() === 'paper')?.hex ?? DEFAULT_PAPER_HEX;
}

/**
 * Assemble → render → paper correction → crop + mark + upload → Lex on alt
 * text → persist one candidate: a new generation group, one content_images row
 * per post, written unselected (the set's selection is made once every candidate
 * has settled). Shared by the morning run and the founder's regenerate and
 * render-with-brief actions. Never throws; on failure nothing is left behind
 * (uploaded objects are removed, no rows).
 */
export async function renderAndPersistImage(params: RenderParams): Promise<RenderResult> {
  const { canon, concept, candidateIndex } = params;
  const primary = params.posts.find((p) => p.platform === 'linkedin') ?? params.posts[0]!;
  const layout = concept.layout;
  const plan: CardPlan = params.card ?? { type: 'image_only', reason: 'no card requested' };
  const groupId = randomUUID();
  const uploaded: string[] = [];

  try {
    // ── 5b.4–5b.5: assemble + render ─────────────────────────────────────────
    // The card type was decided before this: a headline card's art is square.
    const aspectRatio = cardAspectRatio(canon, plan.type);
    const prompt = buildImagePrompt(canon, concept, { aspectRatio, cardType: plan.type });
    const apiKey = process.env['OPENROUTER_API_KEY'];
    if (!apiKey) throw new Error('OPENROUTER_API_KEY is not set; the image render needs OpenRouter.');
    const model = await resolveImageModelId(RENDER_SCOPE);

    const referenceUrls: string[] = [];
    for (const path of canon.styleAnchorPaths.slice(0, MAX_REFERENCE_IMAGES)) {
      const url = await signedUrl(path, ANCHOR_URL_TTL_S);
      if (url) referenceUrls.push(url);
    }

    const rendered = await generateImage({ model, prompt, aspectRatio, referenceUrls }, { apiKey });

    // ── 5b.6: bars → paper → legibility → crop + mark + upload ───────────────
    // Bars first: a letterboxed render puts a black bar where the paper sample
    // is read, and the correction silently skips. Then paper: the stored
    // master, every crop and any anchor promoted from it share the corrected
    // paper. Then the phone-size legibility gate, before anything is uploaded.
    const { image: unbarred, bars } = await stripBars(await toPngMaster(rendered.image));
    if (bars.reject) throw new CandidateRejected(bars.reason, null);
    const { image: master, correction: paper } = await correctPaper(unbarred, paperHex(canon));
    // A photograph of a print shows table or shadow in its corners; a print shows paper, ink or gold.
    const cornerResult = await corners(master, canon.palette.map((p) => p.hex));
    const cornerRecord: CornerRecord = { samples: cornerResult.samples, distances: cornerResult.distances };
    if (!cornerResult.pass) {
      throw new CandidateRejected('corner off-palette — likely a photographed print', null, cornerRecord);
    }
    const legible = await legibility(master);
    if (!legible.pass) throw new CandidateRejected(legible.reason, legible.coverage);
    const folder = `social-images/${new Date().toISOString().slice(0, 10)}/${groupId}`;
    // The unmarked art is kept beside the cards, so a text edit recomposes without a new render.
    const masterPath = `${folder}/${masterFileName(aspectRatio)}`;
    const objects: Array<{ path: string; bytes: Buffer }> = [{ path: masterPath, bytes: master }];
    const cropPaths = new Map<string, { path: string; cropKey: string }>();
    const crops = new Map<string, PlatformCrop>();
    for (const post of params.posts) {
      const crop = platformCrop(post.platform, params.imageSpecs.get(post.platform));
      cropPaths.set(post.contentItemId, { path: `${folder}/${crop.fileName}`, cropKey: crop.cropKey });
      crops.set(`${folder}/${crop.fileName}`, crop);
    }
    // A headline card that cannot be composed (fonts, SVG) becomes an image-only
    // card of the same square art: the run never fails on the type.
    let card: CardPlan = plan;
    let composed: Array<{ path: string; bytes: Buffer }>;
    try {
      composed = await Promise.all(
        [...crops].map(async ([path, crop]) => ({
          path,
          bytes:
            card.type === 'headline'
              ? await composeHeadlineCard(master, { kicker: card.kicker, headline: card.headline }, crop, canon.brandMark, {
                  card: canon.card,
                  paperHex: paperHex(canon),
                })
              : await composePlatformImage(master, crop, canon.brandMark),
        })),
      );
    } catch (err) {
      if (card.type !== 'headline') throw err;
      log.error({ err, groupId, candidateIndex }, 'headline card composition failed — image-only card from the square art');
      card = { type: 'image_only', reason: `composition failed: ${summariseError(err)}` };
      composed = await Promise.all(
        [...crops].map(async ([path, crop]) => ({ path, bytes: await composeSquareImageOnly(master, crop, canon.brandMark, paperHex(canon)) })),
      );
    }
    objects.push(...composed);
    for (const obj of objects) {
      const { error } = await db.storage
        .from(BUCKET)
        .upload(obj.path, obj.bytes, { contentType: 'image/png', upsert: false });
      if (error) throw new Error(`upload of ${obj.path} failed: ${error.message}`);
      uploaded.push(obj.path);
    }

    // ── 5b.7: Lex on the alt text and the headline (advisory, never block) ───
    // The concept's description is classified; the stored alt text leads with
    // the headline, built in code, so a screen reader hears what the card says.
    const headline = card.type === 'headline' ? card.headline : null;
    const kicker = card.type === 'headline' ? card.kicker : null;
    const altText = headlineAltText(headline, concept.alt_text.trim());
    const [verdict, headlineVerdict] = await Promise.all([
      classifyAltText(concept.alt_text.trim()),
      headline ? classifyHeadline(headline) : Promise.resolve(null),
    ]);
    const altTextVerdict = storedVerdict(verdict);

    // ── 5b.8: persist ────────────────────────────────────────────────────────
    const rows = params.posts.map((post) => ({
      content_item_id: post.contentItemId,
      thread_segment_id: null,
      storage_path: cropPaths.get(post.contentItemId)!.path,
      alt_text: altText,
      platform_crop: cropPaths.get(post.contentItemId)!.cropKey,
      sort_order: 0,
      source: 'ai_generated',
      created_by: null,
      generation_group_id: groupId,
      candidate_set_id: params.candidateSetId,
      candidate_index: candidateIndex,
      is_selected: false,
      image_brief: {
        ...concept,
        ...(params.review ? { hook: params.review.hook, review: params.review.concept } : {}),
        ...(headline ? { headline } : {}),
      },
      assembled_prompt: prompt,
      brand_visual_version: canon.version,
      model_id: model,
      generation_ref: rendered.generationRef,
      cost_usd: rendered.costUsd,
      alt_text_verdict: altTextVerdict,
      card_type: card.type,
      headline,
      kicker,
      headline_verdict: headlineVerdict ? storedVerdict(headlineVerdict) : null,
      master_path: masterPath,
    }));
    const { error: insErr } = await db.from('content_images').insert(rows);
    if (insErr) throw new Error(`content_images insert failed: ${insErr.message}`);

    await logActivity([
      {
        agent_name: 'charlie',
        action: 'social_image_generated',
        status: 'pending',
        trigger_type: params.triggerType,
        entity_type: 'content_item',
        entity_id: primary.contentItemId,
        proposed_actions: [
          {
            type: 'social_image',
            generation_group_id: groupId,
            content_item_ids: params.posts.map((p) => p.contentItemId),
            candidate_set_id: params.candidateSetId,
            candidate_index: candidateIndex,
            layout,
            subject: concept.subject,
            tension: concept.tension,
            model_id: model,
            cost_usd: rendered.costUsd,
            references_sent: rendered.referencesDropped ? 0 : referenceUrls.length,
            references_dropped: rendered.referencesDropped,
            bars: { top: bars.top, bottom: bars.bottom, left: bars.left, right: bars.right },
            paper,
            corners: cornerRecord.distances,
            coverage: legible.coverage,
            card_type: card.type,
            ...(card.type === 'image_only' ? { card_reason: card.reason } : {}),
            headline,
            kicker,
            ...(params.review?.headlines
              ? {
                  headlines: params.review.headlines.headlines,
                  headline_choice: params.review.headlines.choice.source,
                  hook_repeat: params.review.headlines.hook_repeat,
                  kicker_flags: params.review.headlines.kicker_flags,
                }
              : {}),
            ...(params.review
              ? {
                  hook: params.review.hook,
                  review_fallback: params.review.log.review_fallback,
                  review_rounds: params.review.log.review_rounds,
                  round_two: params.review.log.round_two,
                  review: params.review.log.concepts,
                }
              : {}),
          },
        ],
      },
      {
        agent_name: 'lex',
        action: 'compliance_checked',
        status: 'pending',
        trigger_type: params.triggerType,
        entity_type: 'content_item',
        entity_id: primary.contentItemId,
        proposed_actions: [
          { type: 'image_alt_text', generation_group_id: groupId, classification: verdict.classification },
          ...(headlineVerdict
            ? [{ type: 'image_headline', generation_group_id: groupId, classification: headlineVerdict.classification }]
            : []),
        ],
      },
    ]);

    return {
      ok: true,
      groupId,
      candidateIndex,
      layout,
      altText,
      cardType: card.type,
      costUsd: rendered.costUsd,
      cropPaths: new Map([...cropPaths].map(([id, c]) => [id, c.path])),
      paper,
      bars,
      coverage: legible.coverage,
    };
  } catch (err) {
    // No partial state: an unmarked or orphaned image never reaches a founder.
    await removeObjects(uploaded);
    if (err instanceof CandidateRejected) {
      log.info({ groupId, candidateIndex, reason: err.reason, coverage: err.coverage }, 'image candidate rejected');
      return {
        ok: false,
        candidateIndex,
        layout,
        reason: err.reason,
        rejected: { reason: err.reason, coverage: err.coverage, ...(err.corners ? { corners: err.corners } : {}) },
      };
    }
    log.error({ err, groupId, candidateIndex }, 'image candidate failed');
    return { ok: false, candidateIndex, layout, reason: summariseError(err) };
  }
}

/**
 * Make one group the selected image of its set, and every other group of the
 * set unselected. Selection is per run: the set spans both platforms' drafts.
 * Unpicked groups are marked not_chosen only when `markOthers` is set, i.e.
 * when a founder chose; the automatic pick at render time is not a judgement.
 */
export async function selectCandidate(
  candidateSetId: string,
  generationGroupId: string,
  opts: { markOthers: boolean },
): Promise<void> {
  // Read, then update by id: a removed or regenerated group keeps its outcome,
  // and SQL's IN never matches the NULL outcome most rows carry.
  const { data, error: readErr } = await db
    .from('content_images')
    .select('id, generation_group_id, review_outcome')
    .eq('candidate_set_id', candidateSetId);
  if (readErr) throw new Error(`reading the candidate set failed: ${readErr.message}`);
  const { onIds, offIds } = planCandidateSelection((data ?? []) as CandidateRow[], generationGroupId);
  if (onIds.length === 0) throw new Error('that candidate is not in this set');

  if (offIds.length > 0) {
    const off: Record<string, unknown> = { is_selected: false };
    if (opts.markOthers) off['review_outcome'] = 'not_chosen';
    const { error } = await db.from('content_images').update(off).in('id', offIds);
    if (error) throw new Error(`clearing the candidate set's selection failed: ${error.message}`);
  }
  const on: Record<string, unknown> = { is_selected: true };
  if (opts.markOthers) on['review_outcome'] = 'kept';
  const { error } = await db.from('content_images').update(on).in('id', onIds);
  if (error) throw new Error(`selecting the candidate failed: ${error.message}`);
}

export interface CandidateSetResult {
  candidateSetId: string;
  /** Every candidate, in concept order. */
  results: RenderResult[];
  /** The selected candidate, or null when every render failed. */
  selected: Extract<RenderResult, { ok: true }> | null;
}

/**
 * Render each concept as a candidate, in parallel, into one candidate set, then
 * select the lowest successful one. A failed candidate leaves nothing behind
 * and does not affect the others.
 */
export async function renderCandidateSet(params: {
  canon: BrandVisual;
  concepts: ImageConcept[];
  posts: PersistedPost[];
  imageSpecs: Map<Platform, unknown>;
  triggerType: 'scheduled' | 'manual';
  /** Render into an existing set (Edit brief) instead of a new one. */
  candidateSetId?: string;
  /** Index for the first concept, after a set's existing candidates. */
  startIndex?: number;
  /** A founder's choice marks the rest not_chosen; the morning run's pick does not. */
  founderChoice?: boolean;
  /** The reviewer's shortlist for these concepts, from briefConcepts. */
  review?: BriefReview;
  /** The run's card, decided before the render; every candidate shares it. */
  card?: CardPlan;
}): Promise<CandidateSetResult> {
  const candidateSetId = params.candidateSetId ?? randomUUID();
  const startIndex = params.startIndex ?? 0;
  const settled = await Promise.allSettled(
    params.concepts.slice(0, MAX_CANDIDATES).map((concept, i) =>
      renderAndPersistImage({
        canon: params.canon,
        concept,
        posts: params.posts,
        imageSpecs: params.imageSpecs,
        triggerType: params.triggerType,
        candidateSetId,
        candidateIndex: startIndex + i,
        ...(params.card ? { card: params.card } : {}),
        ...(params.review
          ? {
              review: {
                hook: params.review.hook,
                concept: params.review.reviews[i] ?? null,
                log: params.review.log,
                headlines: params.review.headlines,
              },
            }
          : {}),
      }),
    ),
  );
  // renderAndPersistImage never throws; a rejection here is a bug, kept as a failure.
  const results: RenderResult[] = settled.map((s, i) =>
    s.status === 'fulfilled'
      ? s.value
      : { ok: false, candidateIndex: startIndex + i, layout: params.concepts[i]?.layout ?? '', reason: summariseError(s.reason) },
  );
  const selected = results.find((r): r is Extract<RenderResult, { ok: true }> => r.ok) ?? null;

  // Rejected renders leave no rows, so the run's activity is their only record.
  const rejected = results.flatMap((r) =>
    !r.ok && r.rejected
      ? [
          {
            candidate_index: r.candidateIndex,
            reason: r.rejected.reason,
            coverage: r.rejected.coverage,
            ...(r.rejected.corners ? { corners: r.rejected.corners } : {}),
          },
        ]
      : [],
  );
  if (rejected.length > 0) {
    await logActivity([
      {
        agent_name: 'charlie',
        action: 'social_image_rejected',
        status: 'pending',
        trigger_type: params.triggerType,
        entity_type: 'content_item',
        entity_id: (params.posts.find((p) => p.platform === 'linkedin') ?? params.posts[0])?.contentItemId ?? null,
        proposed_actions: [{ type: 'social_image', candidate_set_id: candidateSetId, rejected }],
      },
    ]);
  }

  if (selected) {
    try {
      await selectCandidate(candidateSetId, selected.groupId, { markOthers: params.founderChoice ?? false });
    } catch (err) {
      // The rows are in place; a founder can still pick one from the page.
      log.error({ err, candidateSetId }, 'selecting the first candidate failed');
    }
  }
  return { candidateSetId, results, selected };
}

/**
 * Ask for a brief and lint it: concepts that fail are dropped; if none
 * survive, one re-brief carries every flag. Then the editor reviews the clean
 * concepts and the top three are returned, best first, with the review to
 * store. Returns the reason there are none instead (a skip, or two failed
 * briefs). The reviewer never causes a skip.
 */
export async function briefConcepts(
  canon: BrandVisual,
  params: Omit<ImageBriefPromptParams, 'layouts' | 'prohibitedTerms' | 'rewriteInstruction'>,
): Promise<{ concepts: ImageConcept[]; review: BriefReview } | { skip: string; briefAttempts?: BriefFailure[] }> {
  const layouts = activeLayouts(canon);
  if (layouts.length === 0) return { skip: 'The brand visual canon has no active layouts.' };
  const briefParams = { ...params, layouts, prohibitedTerms: canon.prohibitedTerms };
  const lintOpts = { layouts, prohibitedTerms: canon.prohibitedTerms };

  const first = await briefWithRetry(buildImageBriefPrompt(briefParams));
  if ('failed' in first) return { skip: 'brief_failed', briefAttempts: first.failed };
  let brief: ImageBrief = first.brief;
  if (brief.skip) return { skip: brief.skip_reason?.trim() || 'The brief chose not to illustrate this post.' };
  let lint = lintImageBrief(brief, lintOpts);
  if (lint.clean.length === 0) {
    const again = await briefWithRetry(
      buildImageBriefPrompt({ ...briefParams, rewriteInstruction: imageBriefRewriteInstruction(lint.flags) }),
    );
    if ('failed' in again) return { skip: 'brief_failed', briefAttempts: again.failed };
    brief = again.brief;
    if (brief.skip) return { skip: brief.skip_reason?.trim() || 'The brief chose not to illustrate this post.' };
    lint = lintImageBrief(brief, lintOpts);
  }
  if (lint.clean.length === 0) return { skip: `Brief failed lint twice: ${lint.flags.join(' ')}` };
  if (lint.flags.length > 0) log.info({ dropped: lint.flags }, 'image concepts dropped by lint');

  // ── Review → rank: shortlist before any render is paid for ────────────────
  const hook = brief.hook.trim();
  const round1 = lint.clean;
  const headlines1 = lintHeadlines(brief.headlines ?? [], params.postCopy);
  const clean1 = headlines1.filter((h) => h.flags.length === 0).map((h) => h.text);
  const critique1 = await generateCritique(
    buildImageCriticPrompt({ postCopy: params.postCopy, hook, concepts: round1, headlines: clean1 }),
  );
  let concepts = round1;
  let critique = critique1;
  let ranking = rankConcepts(round1, critique1, MAX_CANDIDATES);
  let rounds: 1 | 2 = 1;
  if (ranking.fallback) log.warn({ hadCritique: critique1 !== null }, 'image idea review unusable — rendering in brief order');

  // ── One reviewer-driven re-brief when too few ideas pass ──────────────────
  let roundTwo: RoundTwoRecord = ranking.fallback
    ? { status: 'not_needed', reason: `round one review unusable (${critiqueProblem(critique1, round1.length)}); no notes to re-brief from` }
    : { status: 'not_needed', reason: `${ranking.passed} of ${round1.length} passed in round one` };
  /** Round two's concepts when its review was unusable: logged, never ranked. */
  let unranked: { concepts: ImageConcept[]; critique: Critique | null } | null = null;
  let headlineSource: { headlines: LintedHeadline[]; critique: Critique | null } = { headlines: headlines1, critique: critique1 };
  if (!ranking.fallback && ranking.passed < MAX_CANDIDATES && critique1) {
    const second = await secondRound(briefParams, lintOpts, params.postCopy, hook, round1, critique1, ranking);
    roundTwo = second.record;
    // Round one's headlines win when it has a clean one; otherwise round two's.
    if (clean1.length === 0 && second.headlines) headlineSource = second.headlines;
    log.info({ round_two: second.record }, 'image review round two');
    if (second.record.status === 'ran' && second.merged) {
      concepts = [...round1, ...second.merged.concepts];
      critique = second.merged.critique;
      ranking = rankConcepts(concepts, critique, MAX_CANDIDATES);
      rounds = 2;
    } else if (second.record.status === 'critique_unusable' && second.unranked) {
      unranked = second.unranked;
    }
  }

  const clean = headlineSource.headlines.filter((h) => h.flags.length === 0).map((h) => h.text);
  const choice = chooseHeadline(clean, headlineSource.critique);
  const hookRepeat = hookRepeats(hook, params.history.hooks ?? []);
  if (hookRepeat) log.info({ hook }, 'hook repeats a recent run');
  const kicker = briefKicker(brief.kicker);

  return {
    concepts: ranking.ranked.map((r) => r.concept),
    review: {
      hook,
      reviews: ranking.ranked.map(storedReview),
      log: reviewLog(hook, concepts, round1.length, critique, ranking, rounds, roundTwo, unranked),
      headlines: { headlines: headlineSource.headlines, choice, hook_repeat: hookRepeat, ...kicker },
    },
  };
}

/**
 * The brief's kicker, linted. Pure. A missing or failing kicker is no kicker:
 * the headline sits alone, and nothing falls back to the story's category.
 */
export function briefKicker(text: string | null | undefined): { kicker: string | null; kicker_flags: string[] } {
  const t = typeof text === 'string' ? text.trim().replace(/\s+/g, ' ') : '';
  if (!t) return { kicker: null, kicker_flags: [] };
  const { ok, flags } = lintKicker(t);
  return ok ? { kicker: t, kicker_flags: [] } : { kicker: null, kicker_flags: flags };
}

/**
 * The headlines a card may try, best first: the review's choice, then the
 * other clean ones, so one that does not fit gives way to the next.
 */
export function headlineCandidates(review: HeadlineReview): string[] {
  const clean = review.headlines.filter((h) => h.flags.length === 0).map((h) => h.text);
  return review.choice.headline ? [review.choice.headline, ...clean.filter((h) => h !== review.choice.headline)] : [];
}

/** Lower-case letters and digits only, so "A Lighthouse." and "a lighthouse" are one symbol. */
function symbolKey(symbol: string): string {
  return symbol.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

interface SecondRound {
  record: RoundTwoRecord;
  /** Status 'ran': round two's concepts and a critique covering both rounds (round two's indices shifted past round one's). */
  merged?: { concepts: ImageConcept[]; critique: Critique };
  /** Status 'critique_unusable': round two's concepts and whatever its reviewer returned, for the log only. */
  unranked?: { concepts: ImageConcept[]; critique: Critique | null };
  /** The second brief's headlines and the review that saw them, when it got that far. */
  headlines?: { headlines: LintedHeadline[]; critique: Critique | null };
}

/**
 * The single re-brief driven by the reviewer: its notes on every rejected
 * concept and every symbol already tried. Always says what happened; only a
 * usable second review is ranked, so round one stands otherwise.
 */
async function secondRound(
  briefParams: ImageBriefPromptParams,
  lintOpts: { layouts: ReturnType<typeof activeLayouts>; prohibitedTerms: string[] },
  postCopy: string,
  hook: string,
  round1: ImageConcept[],
  critique1: Critique,
  ranking: Ranking,
): Promise<SecondRound> {
  const scores = new Map(critique1.scores.map((sc) => [sc.index, sc]));
  const rejected = ranking.dropped.flatMap((d) => {
    const sc = scores.get(d.index);
    const concept = round1[d.index - 1];
    return sc && concept ? [{ symbol: concept.symbol, note: sc.note, scores: sc }] : [];
  });
  const tried = round1.map((c) => c.symbol);
  const instruction = reviewerRewriteInstruction(rejected, tried);

  const result = await briefWithRetry(buildImageBriefPrompt({ ...briefParams, reviewerInstruction: instruction }));
  if ('failed' in result) {
    const last = result.failed[result.failed.length - 1]!;
    return {
      record: { status: 'brief_failed', reason: `${last.kind}: ${last.detail}`, concepts_returned: 0, brief_attempts: result.failed },
    };
  }
  const brief = result.brief;
  if (brief.skip) {
    return {
      record: { status: 'brief_skipped', reason: brief.skip_reason?.trim() || 'the second brief chose to skip', concepts_returned: 0 },
    };
  }
  const returned = brief.concepts.length;
  const seen = new Set(tried.map(symbolKey));
  const lint = lintImageBrief(brief, lintOpts);
  // At most one broken object across both rounds: round one's comes first.
  const brokenInRound1 = round1.some(isBrokenConcept);
  const fresh = lint.clean.filter((c) => !seen.has(symbolKey(c.symbol)) && !(brokenInRound1 && isBrokenConcept(c)));
  const headlines2 = lintHeadlines(brief.headlines ?? [], postCopy);
  const clean2 = headlines2.filter((h) => h.flags.length === 0).map((h) => h.text);
  if (fresh.length === 0) {
    const duplicates = lint.clean.length;
    const parts = [
      duplicates > 0 ? `${duplicates} clean concept${duplicates === 1 ? '' : 's'} repeated a round-one symbol` : null,
      lint.flags.length > 0 ? `lint: ${lint.flags.join(' ')}` : null,
    ].filter(Boolean);
    return {
      record: { status: 'no_fresh_concepts', reason: parts.join('; ') || 'no concepts came back', concepts_returned: returned, fresh_clean: 0 },
    };
  }
  const critique2 = await generateCritique(buildImageCriticPrompt({ postCopy, hook, concepts: fresh, headlines: clean2 }));
  // Unusable second review: round one stands rather than ranking half-blind,
  // but what came back is kept for the record.
  const problem = critiqueProblem(critique2, fresh.length);
  if (problem) {
    const parsed = critiqueSchema.safeParse(critique2);
    return {
      record: { status: 'critique_unusable', reason: problem, concepts_returned: returned, fresh_clean: fresh.length },
      unranked: { concepts: fresh, critique: parsed.success ? parsed.data : null },
      headlines: { headlines: headlines2, critique: parsed.success ? parsed.data : null },
    };
  }
  const offset = round1.length;
  return {
    record: { status: 'ran', concepts_returned: returned, fresh_clean: fresh.length },
    merged: {
      concepts: fresh,
      critique: { scores: [...critique1.scores, ...critique2!.scores.map((sc) => ({ ...sc, index: sc.index + offset }))] },
    },
    headlines: { headlines: headlines2, critique: critique2 },
  };
}

type LoggedConcept = ReviewLog['concepts'][number];

function scoreFields(sc: Critique['scores'][number] | undefined) {
  return {
    recognisable: sc?.recognisable ?? null,
    twist_visible: sc?.twist_visible ?? null,
    on_hook: sc?.on_hook ?? null,
    physics_ok: sc?.physics_ok ?? null,
    needs_text: sc?.needs_text ?? null,
    note: sc?.note ?? null,
    total: sc ? sc.recognisable + sc.twist_visible + sc.on_hook : null,
  };
}

/**
 * Every reviewed concept, both rounds, with its scores and fate, so the
 * activity row shows why an idea did not make it. An unusable round two's
 * concepts are appended with whatever in-range scores its reviewer gave; they
 * were never ranked.
 */
function reviewLog(
  hook: string,
  concepts: ImageConcept[],
  round1Count: number,
  critique: Critique | null,
  ranking: Ranking,
  rounds: 1 | 2,
  roundTwo: RoundTwoRecord,
  unranked: { concepts: ImageConcept[]; critique: Critique | null } | null,
): ReviewLog {
  const scores = new Map((critique?.scores ?? []).map((sc) => [sc.index, sc]));
  const ranked = new Map(ranking.ranked.map((r) => [r.concept, r]));
  const dropped = new Map(ranking.dropped.map((d) => [d.index, d.reason]));
  const logged: LoggedConcept[] = concepts.map((concept, i) => {
    const r = ranked.get(concept);
    const reason = dropped.get(i + 1) ?? null;
    return {
      index: i + 1,
      round: i < round1Count ? 1 : 2,
      symbol: concept.symbol,
      ...scoreFields(scores.get(i + 1)),
      rank: r?.rank ?? null,
      outcome: r ? 'shortlisted' : reason ? 'dropped' : 'not_shortlisted',
      reason,
      filled_from_rejected: r?.filled ?? false,
    };
  });
  if (unranked) {
    const own = new Map<number, Critique['scores'][number]>();
    for (const sc of unranked.critique?.scores ?? []) {
      if (sc.index >= 1 && sc.index <= unranked.concepts.length && !own.has(sc.index)) own.set(sc.index, sc);
    }
    unranked.concepts.forEach((concept, i) => {
      logged.push({
        index: concepts.length + i + 1,
        round: 2,
        symbol: concept.symbol,
        ...scoreFields(own.get(i + 1)),
        rank: null,
        outcome: 'not_shortlisted',
        reason: 'round two review unusable; round one stands',
        filled_from_rejected: false,
      });
    });
  }
  return { hook, review_fallback: ranking.fallback, review_rounds: rounds, round_two: roundTwo, concepts: logged };
}

/** Step 5b. Never throws. */
export async function runImageStep(params: ImageStepParams): Promise<ImageStepResult> {
  const images = new Map<string, EmailImage>();
  if (params.posts.length === 0) {
    return { outcome: { status: 'skipped', reason: 'No persisted posts to illustrate.' }, images };
  }
  // The audit rows hang off the LinkedIn draft when there is one.
  const primary = params.posts.find((p) => p.platform === 'linkedin') ?? params.posts[0]!;

  let canon: BrandVisual | null;
  try {
    canon = await loadCanon();
  } catch (err) {
    log.error({ err }, 'brand visual canon load failed');
    return { outcome: { status: 'failed', reason: summariseError(err) }, images };
  }
  if (!canon) {
    log.info('no active brand_visual row — image step disabled');
    return { outcome: { status: 'disabled', reason: 'No active brand_visual canon.' }, images };
  }

  // ── Brief: recent symbols/layouts → hook + six concepts → lint → review ───
  const briefed = await briefConcepts(canon, {
    story: params.story,
    form: params.form,
    postCopy: params.postCopy,
    history: await loadImageHistory(params.accountIds),
  });
  if ('skip' in briefed) {
    await logActivity([
      {
        agent_name: 'charlie',
        action: 'social_image_skipped',
        status: 'pending',
        trigger_type: 'scheduled',
        entity_type: 'content_item',
        entity_id: primary.contentItemId,
        proposed_actions: [
          {
            type: 'social_image',
            skipped: true,
            reason: briefed.skip,
            story_id: params.story.id,
            ...(briefed.briefAttempts ? { brief_attempts: briefed.briefAttempts } : {}),
          },
        ],
      },
    ]);
    return { outcome: { status: 'skipped', reason: briefed.skip }, images };
  }

  // ── Card type, before any render: it decides the art's aspect ratio ──────
  const card = planCard(
    canon,
    headlineCandidates(briefed.review.headlines),
    briefed.review.headlines.kicker,
    cropsFor(params.posts, params.imageSpecs),
  );
  if (card.type === 'image_only') log.info({ reason: card.reason }, 'image-only card');

  // ── Render the candidates in parallel; select the first that succeeds ──────
  const set = await renderCandidateSet({
    canon,
    concepts: briefed.concepts,
    review: briefed.review,
    card,
    posts: params.posts,
    imageSpecs: params.imageSpecs,
    triggerType: 'scheduled',
  });
  const succeeded = set.results.filter((r) => r.ok);
  const cost = succeeded.reduce((sum, r) => sum + (r.ok && r.costUsd !== null ? r.costUsd : 0), 0);
  if (!set.selected) {
    const reasons = set.results.map((r) => (r.ok ? '' : r.reason)).filter(Boolean);
    return {
      outcome: { status: 'failed', candidate_set_id: set.candidateSetId, candidates: 0, reason: reasons.join(' | ') || 'Every candidate failed.' },
      images,
    };
  }

  // Email links are a convenience: a missing URL just means no image in the card.
  for (const post of params.posts) {
    const path = set.selected.cropPaths.get(post.contentItemId);
    const url = path ? await signedUrl(path, EMAIL_URL_TTL_S) : null;
    if (url) images.set(post.contentItemId, { url, altText: set.selected.altText, moreOptions: succeeded.length - 1 });
  }

  return {
    outcome: {
      status: 'generated',
      generation_group_id: set.selected.groupId,
      candidate_set_id: set.candidateSetId,
      candidates: succeeded.length,
      layout: set.selected.layout,
      card_type: set.selected.cardType,
      ...(succeeded.some((r) => r.ok && r.costUsd !== null) ? { cost_usd: Number(cost.toFixed(4)) } : {}),
    },
    images,
  };
}
