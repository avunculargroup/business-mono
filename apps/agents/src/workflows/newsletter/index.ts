import { createWorkflow, createStep } from '@mastra/core/workflows';
import { z } from 'zod';
import { randomUUID } from 'crypto';
import { supabase, contentVectorSearch, newsVectorSearch } from '@platform/db';
import { stepRequestContext } from '../../config/model.js';
import { rex } from '../../agents/researcher/index.js';
import { assertShortlistParsed, answerPreview, hasOverallScore, missingDraftReview } from './storySelection.js';
import { createLogger } from '../../lib/logger.js';
import { charlie } from '../../agents/contentCreator/index.js';
import { editor } from '../../agents/editorial/index.js';
import { embedText } from '../../lib/contentEmbeddings.js';
import {
  scoreAndRank,
  contentHitToRankable,
  newsHitToRankable,
  TIME_RANGE_DAYS,
  NEWSLETTER_QUERY_SEED,
  NEWSLETTER_RETRIEVAL_THRESHOLD,
  excludeRecentlyUsed,
  attachSourceLinks,
  furtherReadingByStory,
} from './retrieval.js';
import { coerceToSchema } from './coerce.js';
import { applyIssueEdit } from './editing.js';
import { saveFeatureImageOptions } from './featureImages.js';
import { STOCK_PHRASES, draftFixes, sentenceCaseTitle, sharedClosings, uncheckedFigures } from './quality.js';
import { parseIssue, pastProseBrief, pastStoriesBrief, repeatedPhrases, type PastIssue } from './recentIssues.js';
import { assembleNewsletter, countWords, overLengthStoryIds, type CompanyVars } from './assembly.js';
import {
  buildGate1Message,
  buildGate2Message,
  buildNoStoriesMessage,
  editionLabel,
  gateShortlist,
  researchProgressLabel,
} from './messages.js';
import { loadCompanyIdentity } from '../../lib/companyProfile.js';
import { setWorkflowProgress, clearWorkflowProgress } from '../../lib/workflowProgress.js';
import {
  newsletterInputSchema,
  retrievedItemSchema,
  storyShortlistSchema,
  storyCandidateSchema,
  researchNoteSchema,
  storyDraftSchema,
  introOutroSchema,
  editorialReviewSchema,
  reviewedStorySchema,
  newsletterStateSchema,
  newsletterCompletedSchema,
  newsletterOutputSchema,
  gate1ResumeSchema,
  gate1SuspendSchema,
  gate2ResumeSchema,
  type StoryCandidate,
  type SourceLink,
  type ResearchNote,
  type StoryDraft,
  type ReviewedStory,
  type EditorialReview,
  type NewsletterInput,
  type TimeRange,
} from './schemas.js';

const DEFAULT_AUDIENCE =
  'Australian CFOs and finance executives evaluating bitcoin treasury strategy — sophisticated, sceptical, time-poor. They want signal, not noise.';

function audienceFor(input: NewsletterInput): string {
  return input.audienceContext?.trim() || DEFAULT_AUDIENCE;
}

const DEFAULT_VOICE = 'Plain, confident advisor tone.';

/** The publication's own voice for the drafting prompts, else the default. */
function voiceFor(input: NewsletterInput): string {
  return input.voice?.trim() || DEFAULT_VOICE;
}

/** Further reading links per story, each link under one story only. */
function linksFor(stories: StoryCandidate[]): Record<string, SourceLink[]> {
  return furtherReadingByStory(stories);
}

// Issues checked for repeated stories and wording: the last two cover a
// fortnight of a weekly newsletter, the gap Carri flagged repeats across, and
// "the previous couple" Chris asked for (28 Dec 2026).
const RECENT_ISSUES_CHECKED = 2;

/**
 * The markdown of the publication's last couple of issues, newest first. Only
 * the same publication's (an old BTS Monthly Briefing isn't The Treasury
 * Note's), and never a discarded one. Best-effort: on an error, none.
 */
async function fetchRecentIssues(input: NewsletterInput): Promise<string[]> {
  try {
    const name = input.publicationName?.trim();
    let query = supabase
      .from('newsletter_runs')
      .select('content_item_id')
      .not('content_item_id', 'is', null)
      .is('discarded_at', null)
      .order('started_at', { ascending: false })
      .limit(RECENT_ISSUES_CHECKED);
    query = name ? query.eq('publication_name', name) : query.is('publication_name', null);
    const { data: runs } = await query;
    const ids = ((runs ?? []) as Array<{ content_item_id: string | null }>)
      .map((r) => r.content_item_id)
      .filter((id): id is string => !!id);
    if (ids.length === 0) return [];
    const { data } = await supabase.from('content_items').select('id, body').in('id', ids);
    const byId = new Map(((data ?? []) as Array<{ id: string; body: string | null }>).map((r) => [r.id, r.body ?? '']));
    return ids.map((id) => byId.get(id) ?? '').filter(Boolean);
  } catch (err) {
    log.warn({ err }, 'could not load recent issues (continuing without them)');
    return [];
  }
}

async function loadPastIssues(input: NewsletterInput): Promise<PastIssue[]> {
  return (await fetchRecentIssues(input)).map(parseIssue);
}

async function fetchBrandTone(): Promise<string> {
  const { data } = await supabase
    .from('brand_assets')
    .select('content')
    .eq('type', 'tone_of_voice')
    .eq('is_active', true)
    .limit(1)
    .maybeSingle();
  return (data?.content as string | undefined) ?? '';
}

/**
 * Placeholder values for the newsletter footer, from two sources.
 *
 * `company_profile` holds the legal identity — trading name, ABN, website —
 * under its own column names, and is the only home for it since migration
 * `20260916000000`. `company_records` still holds the free-form reference
 * material the footer also reads (`tagline`). The profile is merged last so
 * that a record type colliding with one of its columns loses.
 */
async function fetchCompanyVars(): Promise<CompanyVars> {
  const [records, profile] = await Promise.all([
    supabase.from('company_records').select('type_key, value'),
    loadCompanyIdentity(),
  ]);

  const vars: CompanyVars = {};
  for (const row of (records.data ?? []) as Array<{ type_key: string; value: string | null }>) {
    if (row.value) vars[row.type_key] = row.value;
  }
  for (const [key, value] of Object.entries(profile ?? {})) {
    if (value) vars[key] = value;
  }
  return vars;
}

const log = createLogger('newsletter');

// Rex's default output cap is 8,192 tokens. These steps run on a reasoning
// model (model_configs), whose thinking counts against that cap, so the
// shortlist was cut off mid-answer (finish reason "length", 25 Dec 2026).
const REX_NEWSLETTER_MAX_OUTPUT_TOKENS = 32768;
// Charlie's default is 16,384 on the same kind of model. All five story drafts
// came back empty on 25 Dec 2026 while the short intro came through, which
// fits the same cause, so his newsletter drafting gets the same room as Rex.
const CHARLIE_NEWSLETTER_MAX_OUTPUT_TOKENS = 32768;

// ── Step 1: Ingest & retrieve ────────────────────────────────────────────────
const retrieveStep = createStep({
  id: 'retrieve',
  inputSchema: newsletterInputSchema,
  outputSchema: z.object({
    input: newsletterInputSchema,
    pool: z.array(retrievedItemSchema),
  }),
  execute: async ({ inputData, runId }) => {
    const input = inputData;
    await setWorkflowProgress(runId, 'retrieve', 'Gathering source material…');
    const queryEmbedding = await embedText(NEWSLETTER_QUERY_SEED);
    const days = TIME_RANGE_DAYS[input.timeRange];

    // News is the primary source (most candidates); internal content
    // supplements it. Both use a low similarity floor
    // (NEWSLETTER_RETRIEVAL_THRESHOLD) so the ideation net stays wide — the pool
    // is capped by count, re-ranked by composite score, and the human/Rex curate
    // from there.
    const [newsHits, contentHits] = await Promise.all([
      newsVectorSearch(queryEmbedding, {
        count: input.storyCount * 4,
        days,
        threshold: NEWSLETTER_RETRIEVAL_THRESHOLD,
      }),
      contentVectorSearch(queryEmbedding, {
        count: input.storyCount * 2,
        days,
        threshold: NEWSLETTER_RETRIEVAL_THRESHOLD,
      }),
    ]);

    const ranked = scoreAndRank(
      [...newsHits.map(newsHitToRankable), ...contentHits.map(contentHitToRankable)],
      input.timeRange,
    );
    const pool = excludeRecentlyUsed(ranked, await fetchRecentIssues(input));
    return { input, pool };
  },
});

// ── Step 2: Story selection (Rex) ─────────────────────────────────────────────
const selectStoriesStep = createStep({
  id: 'select_stories',
  inputSchema: z.object({
    input: newsletterInputSchema,
    pool: z.array(retrievedItemSchema),
  }),
  outputSchema: z.object({
    input: newsletterInputSchema,
    pool: z.array(retrievedItemSchema),
    shortlist: storyShortlistSchema,
  }),
  execute: async ({ inputData, runId }) => {
    const { input, pool } = inputData;
    await setWorkflowProgress(runId, 'select_stories', 'Rex is selecting stories…');
    const [tone, past] = await Promise.all([fetchBrandTone(), loadPastIssues(input)]);
    const pastStories = past.length
      ? `\n\nStories in the last ${past.length === 1 ? 'issue' : `${past.length} issues`}, which readers have already had:\n${pastStoriesBrief(past)}\n`
      : '';

    const prompt = `You are selecting stories for the BTS newsletter.

Audience: ${audienceFor(input)}
Target story count: ${input.storyCount} (return ${input.storyCount + 2} candidates so the human has options)
Lookback window: past ${input.timeRange}

Brand voice summary:
${tone || '(none on file — apply plain, confident, no-hype BTS voice)'}

Retrieved content pool (most relevant first). This is news-led: items with source_table "news_items" are external Bitcoin news (the primary source, each with a url); "content_items" and "interactions" are BTS's own internal content and client conversations that can add an internal angle or supporting data.
${JSON.stringify(pool, null, 2)}
${pastStories}
Your tasks:
1. Cluster related items into coherent story angles, leading with the news and layering internal context where it strengthens the story.
2. Score each candidate on relevance, timeliness, and completeness of available data.
3. Flag stories that are relevant but thin on supporting data (needs_research = true) and suggest research_queries.
4. Produce ${input.storyCount + 2} candidates and recommend the best ${input.storyCount}.
5. Give each recommended story its own subject. If two candidates centre on the same company, person or event (say, Strategy's buying and Strategy's share price), merge them into one story, so no company or event leads more than one story in the issue.
6. The publication covers bitcoin and macro. When the pool has a macro item that bears on bitcoin holders (rates, liquidity, currencies, credit, inflation), recommend at least one macro story.${
      past.length
        ? `
7. Don't repeat a story from the recent issues above. Only bring one back if something materially new has happened since; then angle it as the update, and say in rex_rationale what's new.`
        : ''
    }

Use the item ids in source_ids (and the news urls when citing). Only list an item in a story's source_ids when that story is about it: the issue shows those items' links as the story's Further reading. If no news item fits a story, leave the news out of its source_ids rather than borrowing one from another story. Generate a unique story_id for each candidate.`;

    const fallback = {
      candidates: [] as StoryCandidate[],
      recommended: [] as string[],
      rex_editorial_note: 'Story selection failed — no candidates produced.',
    };

    // No tools: the pool above is the whole input. With tools on, Rex ran his
    // own news searches instead, and his answer never came back as a shortlist
    // (24 Dec 2026).
    const response = await rex.generate([{ role: 'user', content: prompt }], {
      requestContext: stepRequestContext('newsletter.story_selection'),
      modelSettings: { maxOutputTokens: REX_NEWSLETTER_MAX_OUTPUT_TOKENS },
      toolChoice: 'none',
      structuredOutput: {
        schema: storyShortlistSchema,
        errorStrategy: 'fallback',
        fallbackValue: fallback,
      },
    });
    if (response.usedFallbackValue) {
      log.warn({ step: 'select_stories', runId, ...answerPreview(response) }, 'unusable model answer');
    }
    assertShortlistParsed(response);

    // Ensure every candidate has a story_id even if the model omitted one.
    const shortlist = coerceToSchema(storyShortlistSchema, response.object ?? fallback);
    shortlist.candidates = attachSourceLinks(
      shortlist.candidates.map((c) => ({
        ...c,
        story_id: c.story_id || randomUUID(),
      })),
      pool,
    );
    return { input, pool, shortlist };
  },
});

// ── Step 3: Human gate 1 — story selection approval ───────────────────────────
const gate1Step = createStep({
  id: 'gate1',
  inputSchema: z.object({
    input: newsletterInputSchema,
    pool: z.array(retrievedItemSchema),
    shortlist: storyShortlistSchema,
  }),
  resumeSchema: gate1ResumeSchema,
  suspendSchema: gate1SuspendSchema,
  outputSchema: z.object({
    input: newsletterInputSchema,
    approvedStories: z.array(storyCandidateSchema),
  }),
  execute: async ({ inputData, resumeData, suspend, bail, runId }) => {
    const { input, pool, shortlist } = inputData;

    if (!resumeData) {
      // No candidates → nothing to approve. Don't suspend at the gate (an empty
      // approval prompt is useless); end the run with a diagnostic reason so the
      // director learns *why* it was empty instead of approving nothing.
      if (shortlist.candidates.length === 0) {
        await clearWorkflowProgress(runId);
        const reason = buildNoStoriesMessage({ timeRange: input.timeRange, poolSize: pool.length });
        return bail({
          noStories: true as const,
          reason,
          timeRange: input.timeRange,
          candidatesFound: 0,
        });
      }

      const message = buildGate1Message({
        candidates: shortlist.candidates,
        recommendedIds: shortlist.recommended,
        timeRange: input.timeRange,
      });
      await clearWorkflowProgress(runId);
      await suspend({ gate: 'gate1' as const, message, shortlist: gateShortlist(shortlist) });
      // Unreachable after suspend resolves the run; the resumed pass re-enters
      // execute with resumeData populated.
      return { input, approvedStories: [] };
    }

    const byId = new Map(shortlist.candidates.map((c) => [c.story_id, c]));
    let approvedStories: StoryCandidate[] = shortlist.recommended
      .map((id) => byId.get(id))
      .filter((c): c is StoryCandidate => Boolean(c));

    if (resumeData.decision === 'adjust' && resumeData.adjustment) {
      // Rex revises the shortlist applying the human's instruction — a single
      // agent invocation, not a full workflow re-run.
      await setWorkflowProgress(runId, 'gate1', 'Rex is reworking the shortlist…');
      const prompt = `The human reviewed your newsletter shortlist and asked for changes.

Original candidates:
${JSON.stringify(shortlist.candidates, null, 2)}

Currently recommended story_ids: ${JSON.stringify(shortlist.recommended)}

Human instruction: "${resumeData.adjustment}"

Apply the instruction and return the revised shortlist. Keep ${input.storyCount} recommended stories. Reuse existing story_ids where the story is unchanged.`;

      const response = await rex.generate([{ role: 'user', content: prompt }], {
        requestContext: stepRequestContext('newsletter.story_rerank'),
        modelSettings: { maxOutputTokens: REX_NEWSLETTER_MAX_OUTPUT_TOKENS },
        toolChoice: 'none',
        structuredOutput: {
          schema: storyShortlistSchema,
          errorStrategy: 'fallback',
          fallbackValue: shortlist,
        },
      });
      if (response.usedFallbackValue) {
        log.warn({ step: 'story_rerank', ...answerPreview(response) }, 'unusable model answer');
      }
      const revised = coerceToSchema(storyShortlistSchema, response.object ?? shortlist);
      revised.candidates = attachSourceLinks(revised.candidates, pool);
      const revisedById = new Map(revised.candidates.map((c) => [c.story_id, c]));
      approvedStories = revised.recommended
        .map((id) => revisedById.get(id))
        .filter((c): c is StoryCandidate => Boolean(c));
    }

    return { input, approvedStories };
  },
});

// ── Step 4: Research & enrich (Rex) ──────────────────────────────────────────
const researchStep = createStep({
  id: 'research_enrich',
  inputSchema: z.object({
    input: newsletterInputSchema,
    approvedStories: z.array(storyCandidateSchema),
  }),
  outputSchema: z.object({
    input: newsletterInputSchema,
    approvedStories: z.array(storyCandidateSchema),
    researchNotes: z.array(researchNoteSchema),
  }),
  execute: async ({ inputData, runId }) => {
    const { input, approvedStories } = inputData;
    const needsResearch = approvedStories.filter(
      (s) => s.needs_research && s.data_completeness < 8,
    );
    if (needsResearch.length > 0) {
      await setWorkflowProgress(runId, 'research_enrich', researchProgressLabel(needsResearch.length));
    }

    const researchNotes: ResearchNote[] = [];
    for (const story of needsResearch) {
      const prompt = `Research to strengthen this newsletter story. Internal data is thin; find up to 3 high-quality external sources that add evidence. Lead with what BTS already knows — external research is supporting evidence only.

Story: ${story.working_title}
Angle: ${story.angle}
Key points: ${JSON.stringify(story.key_points)}
Suggested queries: ${JSON.stringify(story.research_queries ?? [])}

Return a structured research note for story_id ${story.story_id}.`;

      const fallback: ResearchNote = {
        story_id: story.story_id,
        sources: [],
        research_summary: '',
        confidence: 'low',
      };
      const response = await rex.generate([{ role: 'user', content: prompt }], {
        requestContext: stepRequestContext('newsletter.research_enrich'),
        modelSettings: { maxOutputTokens: REX_NEWSLETTER_MAX_OUTPUT_TOKENS },
        structuredOutput: {
          schema: researchNoteSchema,
          errorStrategy: 'fallback',
          fallbackValue: fallback,
        },
      });
      if (response.usedFallbackValue) {
        log.warn({ step: 'research_enrich', storyId: story.story_id, ...answerPreview(response) }, 'unusable model answer');
      }
      researchNotes.push(coerceToSchema(researchNoteSchema, response.object ?? fallback));
    }

    return { input, approvedStories, researchNotes };
  },
});

// ── Step 5: Draft generation (Charlie, parallel) ─────────────────────────────
const NO_TOOL_INSTRUCTION =
  'Return ONLY the structured object. Do not call any tool (no persist_content_draft, no supabase tools). This is a workflow draft — persistence happens later.';

const DRAFT_ATTEMPTS = 2;

/** The drafting prompts' note on the last couple of issues' wording. */
function pastWordingNote(past: PastIssue[]): string {
  if (past.length === 0) return '';
  return `Recent issues, which readers have already read. Don't reuse their openings, phrases, metaphors or framing, and don't retell their stories: say things freshly.
${pastProseBrief(past)}

`;
}

/** The issue's other stories, so a draft doesn't cover their ground. */
function otherStoriesNote(story: StoryCandidate, all: StoryCandidate[]): string {
  const others = all.filter((s) => s.story_id !== story.story_id);
  if (others.length === 0) return '';
  return `The issue's other stories, drafted alongside this one. Don't cover their ground or repeat their facts and figures:
${others.map((s) => `- ${s.working_title}: ${s.angle}`).join('\n')}

`;
}

const STOCK_PHRASE_LIST = STOCK_PHRASES.map((p) => p.label).join('; ');

async function draftStory(
  story: StoryCandidate,
  note: ResearchNote | undefined,
  input: NewsletterInput,
  past: PastIssue[] = [],
  all: StoryCandidate[] = [],
): Promise<StoryDraft> {
  const prompt = `Draft one newsletter story in BTS brand voice.

Audience: ${audienceFor(input)}
Target length: ${input.targetWordCount} words (stay within 20%).

Story angle: ${story.angle}
Working title: ${story.working_title}
Key points to cover: ${JSON.stringify(story.key_points)}
Rex's rationale: ${story.rex_rationale}
${note && note.research_summary ? `External research (supporting evidence only):\n${note.research_summary}\nSources: ${JSON.stringify(note.sources)}` : 'No external research — lead with the internal BTS perspective.'}

Hard constraints: "Bitcoin" (capital B) = network/protocol; "bitcoin" (lowercase b) = the currency. No exclamation marks. No crypto-native slang. Lead with insight, not background. No links or source list in the body: the issue adds Further reading links under each story.

Style:
- draft_title in sentence case: capital on the first word and on names only.
- At most one dash for an aside in the whole story; use full stops, commas or brackets otherwise.
- No stock phrases or clichés (for example: ${STOCK_PHRASE_LIST}).
- End on the story's own last point. Don't close with a line addressed to a type of reader, such as "For Australian businesses weighing…" or "For anyone holding…".
- Every figure must come from the key points or research above. Don't work out new totals or use a "reference price"; if a figure isn't given, say it without the number.

Voice: ${voiceFor(input)}

${otherStoriesNote(story, all)}${pastWordingNote(past)}${NO_TOOL_INSTRUCTION}`;

  const fallback: StoryDraft = {
    story_id: story.story_id,
    working_title: story.working_title,
    draft_title: story.working_title,
    body: '',
    word_count: 0,
    key_message: '',
    sources_used: story.source_ids,
    charlie_note: 'Draft generation failed.',
  };

  // A draft can come back unusable (25 Dec 2026: all five stories empty, with
  // nothing logged). Log the answer and try once more before giving up; an
  // empty body then reaches the gate as "draft missing".
  const generate = async (content: string): Promise<StoryDraft | null> => {
    const response = await charlie.generate([{ role: 'user', content }], {
      requestContext: stepRequestContext('newsletter.draft_generation'),
      modelSettings: { maxOutputTokens: CHARLIE_NEWSLETTER_MAX_OUTPUT_TOKENS },
      structuredOutput: {
        schema: storyDraftSchema,
        errorStrategy: 'fallback',
        fallbackValue: fallback,
      },
    });
    const answer = coerceToSchema(storyDraftSchema, response.object ?? fallback);
    if (!response.usedFallbackValue && answer.body.trim()) return answer;
    log.warn({ step: 'draft_generation', storyId: story.story_id, ...answerPreview(response) }, 'unusable model answer');
    return null;
  };

  let draft = fallback;
  for (let attempt = 1; attempt <= DRAFT_ATTEMPTS; attempt++) {
    const answer = await generate(prompt);
    if (answer) {
      draft = answer;
      break;
    }
  }

  // Wording the draft shares with a recent issue, and the habits quality.ts
  // checks for (stock phrases, dashes, a formula closing), go back to Charlie
  // once, by name. The rewrite stands only if it has fewer problems.
  const problems = (body: string) => [
    ...repeatedPhrases(body, past).map((p) => `Rephrase "${p}", which also appeared in a recent issue.`),
    ...draftFixes(body),
  ];
  const found = draft.body.trim() ? problems(draft.body) : [];
  if (found.length > 0) {
    const rewrite = await generate(`${prompt}

Your earlier draft is below. Fix these and keep the rest:
${found.map((p) => `- ${p}`).join('\n')}

Earlier draft:
${draft.body}`);
    if (rewrite && problems(rewrite.body).length < found.length) draft = rewrite;
  }
  return { ...draft, story_id: story.story_id, word_count: countWords(draft.body) };
}

/**
 * Stories drafted side by side can close the same way (26 Dec 2026: three
 * ended "For Australian businesses weighing…"). Each later story whose closing
 * starts like an earlier one's goes back to Charlie once for a new last
 * paragraph; the rewrite stands only if its closing no longer matches.
 */
async function varyClosings(drafts: StoryDraft[]): Promise<StoryDraft[]> {
  const shared = sharedClosings(drafts.map((d) => ({ story_id: d.story_id, body: d.body })));
  if (shared.length === 0) return drafts;
  const out = [...drafts];
  for (const id of shared) {
    const idx = out.findIndex((d) => d.story_id === id);
    const draft = out[idx]!;
    const response = await charlie.generate(
      [
        {
          role: 'user',
          content: `This newsletter story ends the same way as another story in the issue. Rewrite only its last paragraph so it ends on this story's own point, and keep everything else word for word. Don't address a type of reader ("For Australian businesses…").

Story:
${draft.body}

${NO_TOOL_INSTRUCTION}`,
        },
      ],
      {
        requestContext: stepRequestContext('newsletter.draft_generation'),
        modelSettings: { maxOutputTokens: CHARLIE_NEWSLETTER_MAX_OUTPUT_TOKENS },
        structuredOutput: { schema: storyDraftSchema, errorStrategy: 'fallback', fallbackValue: draft },
      },
    );
    const answer = coerceToSchema(storyDraftSchema, response.object ?? draft);
    if (response.usedFallbackValue || !answer.body.trim()) continue;
    const candidate = { ...draft, body: answer.body, word_count: countWords(answer.body) };
    const trial = out.map((d, i) => (i === idx ? candidate : d));
    if (!sharedClosings(trial.map((d) => ({ story_id: d.story_id, body: d.body }))).includes(id)) out[idx] = candidate;
  }
  return out;
}

const draftStep = createStep({
  id: 'draft_generation',
  inputSchema: z.object({
    input: newsletterInputSchema,
    approvedStories: z.array(storyCandidateSchema),
    researchNotes: z.array(researchNoteSchema),
  }),
  outputSchema: z.object({
    input: newsletterInputSchema,
    approvedStories: z.array(storyCandidateSchema),
    researchNotes: z.array(researchNoteSchema),
    drafts: z.array(storyDraftSchema),
    introOutro: introOutroSchema,
  }),
  execute: async ({ inputData, runId }) => {
    const { input, approvedStories, researchNotes } = inputData;
    await setWorkflowProgress(runId, 'draft_generation', 'Charlie is drafting the newsletter…');
    const notesById = new Map(researchNotes.map((n) => [n.story_id, n]));
    const past = await loadPastIssues(input);

    // Stories drafted in parallel; intro/outro generated alongside.
    const [drafts, introOutro] = await Promise.all([
      Promise.all(approvedStories.map((s) => draftStory(s, notesById.get(s.story_id), input, past, approvedStories))).then(
        varyClosings,
      ),
      (async () => {
        const prompt = `Write a brief newsletter intro and outro in BTS brand voice.

Audience: ${audienceFor(input)}
This issue's stories: ${JSON.stringify(approvedStories.map((s) => s.working_title))}

intro: 60–80 words that open the issue and set its editorial tone. It runs straight under the masthead, so give it no heading and don't open with "From the team" or a greeting. Name each story's subject at most once, and give no figures: the stories carry them. At most one dash; no stock phrases. End on the week's point, not a signpost line about the issue itself (such as "Five stories. No predictions." or "Let's make sense of what happened").
outro: a brief sign-off.

No exclamation marks. Voice: ${voiceFor(input)}

${pastWordingNote(past)}${NO_TOOL_INSTRUCTION}`;
        const response = await charlie.generate([{ role: 'user', content: prompt }], {
          requestContext: stepRequestContext('newsletter.draft_generation'),
          modelSettings: { maxOutputTokens: CHARLIE_NEWSLETTER_MAX_OUTPUT_TOKENS },
          structuredOutput: {
            schema: introOutroSchema,
            errorStrategy: 'fallback',
            fallbackValue: { intro: '', outro: '' },
          },
        });
        return coerceToSchema(introOutroSchema, response.object ?? { intro: '', outro: '' });
      })(),
    ]);

    return { input, approvedStories, researchNotes, drafts, introOutro };
  },
});

// ── Step 6: Editorial review (Editor, parallel) ──────────────────────────────
/** Everything a story's figures can come from: Rex's angle and key points, and its research. */
function storySources(story: StoryCandidate | undefined, note: ResearchNote | undefined): string {
  return [
    story?.angle,
    ...(story?.key_points ?? []),
    story?.rex_rationale,
    note?.research_summary,
    ...(note?.sources ?? []).flatMap((s) => [s.title, s.key_excerpt]),
  ]
    .filter(Boolean)
    .join('\n');
}

async function reviewDraft(
  draft: StoryDraft,
  input: NewsletterInput,
  past: PastIssue[] = [],
  story?: StoryCandidate,
  note?: ResearchNote,
): Promise<ReviewedStory> {
  // Nothing to review. Asked anyway, the editor writes a story from the title
  // alone, with figures nobody checked (25 Dec 2026).
  if (!draft.body.trim()) {
    return {
      story_id: draft.story_id,
      title: draft.draft_title,
      body: '',
      word_count: 0,
      review: missingDraftReview(draft.story_id),
    };
  }

  const prompt = `Review this newsletter story draft against BTS brand voice and audience fit.

Target word count: ${input.targetWordCount} (current: ${draft.word_count}).
Audience: ${audienceFor(input)}

Draft title: ${draft.draft_title}
Draft body:
${draft.body}

Charlie's note: ${draft.charlie_note}

What the story's figures can come from (Rex's key points and the research):
${storySources(story, note) || '(nothing on file)'}
${(() => {
  const figures = uncheckedFigures(draft.body, storySources(story, note));
  return figures.length
    ? `\nThese figures don't appear in what the story's figures can come from. Count each against evidence_quality, and in any revised_draft drop it or say it without the number:\n${figures.map((f) => `- ${f}`).join('\n')}\n`
    : '';
})()}
Count each of these against voice_match, and fix them in any revised_draft: stock phrases or clichés (for example ${STOCK_PHRASE_LIST}); more than one dash used for an aside; a closing line addressed to a type of reader ("For Australian businesses weighing…").
${(() => {
  const repeats = repeatedPhrases(draft.body, past);
  return repeats.length
    ? `\nThese phrases also appeared in a recent issue, which readers have already read. Count reuse against voice_match, and rephrase them in any revised_draft:\n${repeats.map((p) => `- "${p}"`).join('\n')}\n`
    : '';
})()}
Score every rubric dimension, decide passes_gate (voice_match >= 7 AND audience_fit >= 7), give a specific critique, and — only if it fails — supply a revised_draft that fixes the problems.`;

  const fallback: EditorialReview = {
    story_id: draft.story_id,
    scores: {
      voice_match: 7,
      audience_fit: 7,
      bitcoin_accuracy: 7,
      clarity: 7,
      evidence_quality: 7,
      length_discipline: 7,
    },
    overall_score: 0, // no score: the gate message shows "review unavailable"
    passes_gate: true,
    critique: 'Editorial review unavailable — passing through Charlie\'s draft unchanged.',
    editor_note: 'Review failed; draft used as-is.',
  };

  const response = await editor.generate([{ role: 'user', content: prompt }], {
    requestContext: stepRequestContext('newsletter.editorial_review'),
    structuredOutput: {
      schema: editorialReviewSchema,
      errorStrategy: 'fallback',
      fallbackValue: fallback,
    },
  });
  // A review with no overall score used to be coerced to 0/10 and a fail, which
  // also swapped in the editor's rewrite (25 Dec 2026). Without a score the
  // review tells us nothing, so treat it as unavailable and keep Charlie's draft.
  const usable = !response.usedFallbackValue && hasOverallScore(response.object);
  if (!usable) {
    log.warn({ step: 'editorial_review', storyId: draft.story_id, ...answerPreview(response) }, 'unusable model answer');
  }
  const review = usable ? coerceToSchema(editorialReviewSchema, response.object) : fallback;

  // Use the editor's revision when the draft failed the gate and a revision
  // was supplied; otherwise keep Charlie's draft.
  const finalBody = !review.passes_gate && review.revised_draft ? review.revised_draft : draft.body;
  const figures = uncheckedFigures(finalBody, storySources(story, note));
  return {
    story_id: draft.story_id,
    // One heading style across the issue: sentence case, names kept.
    title: sentenceCaseTitle(draft.draft_title, finalBody),
    body: finalBody,
    word_count: countWords(finalBody),
    review,
    ...(figures.length ? { unchecked_figures: figures } : {}),
  };
}

const reviewStep = createStep({
  id: 'editorial_review',
  inputSchema: z.object({
    input: newsletterInputSchema,
    approvedStories: z.array(storyCandidateSchema),
    researchNotes: z.array(researchNoteSchema),
    drafts: z.array(storyDraftSchema),
    introOutro: introOutroSchema,
  }),
  outputSchema: z.object({
    input: newsletterInputSchema,
    approvedStories: z.array(storyCandidateSchema),
    researchNotes: z.array(researchNoteSchema),
    reviewed: z.array(reviewedStorySchema),
    introOutro: introOutroSchema,
  }),
  execute: async ({ inputData, runId }) => {
    const { input, approvedStories, researchNotes, drafts, introOutro } = inputData;
    await setWorkflowProgress(runId, 'editorial_review', 'Editorial review in progress…');
    const past = await loadPastIssues(input);
    const storiesById = new Map(approvedStories.map((s) => [s.story_id, s]));
    const notesById = new Map(researchNotes.map((n) => [n.story_id, n]));
    const reviewed = await Promise.all(
      drafts.map((d) => reviewDraft(d, input, past, storiesById.get(d.story_id), notesById.get(d.story_id))),
    );
    return { input, approvedStories, researchNotes, reviewed, introOutro };
  },
});

// ── Step 7: Assembly ──────────────────────────────────────────────────────────
// Title reflects both the edition cadence (week/fortnight/month) and the date
// the run was assembled, e.g. "BTS Weekly Briefing — 27 June 2026".
function newsletterTitle(date: Date, timeRange: TimeRange, publicationName?: string | null): string {
  const runDate = date.toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const name = publicationName?.trim();
  return name ? `${name} — ${runDate}` : `BTS ${editionLabel(timeRange)} Briefing — ${runDate}`;
}

const assembleStep = createStep({
  id: 'assemble',
  inputSchema: z.object({
    input: newsletterInputSchema,
    approvedStories: z.array(storyCandidateSchema),
    researchNotes: z.array(researchNoteSchema),
    reviewed: z.array(reviewedStorySchema),
    introOutro: introOutroSchema,
  }),
  outputSchema: z.object({
    input: newsletterInputSchema,
    approvedStories: z.array(storyCandidateSchema),
    researchNotes: z.array(researchNoteSchema),
    reviewed: z.array(reviewedStorySchema),
    introOutro: introOutroSchema,
    title: z.string(),
    markdown: z.string(),
    totalWordCount: z.number(),
    overLengthIds: z.array(z.string()),
  }),
  execute: async ({ inputData, runId }) => {
    const { input, approvedStories, reviewed, introOutro } = inputData;
    await setWorkflowProgress(runId, 'assemble', 'Assembling the draft…');
    const company = await fetchCompanyVars();
    const now = new Date();
    const title = newsletterTitle(now, input.timeRange, input.publicationName);
    const markdown = assembleNewsletter({
      title,
      date: now,
      intro: introOutro.intro,
      outro: introOutro.outro,
      stories: reviewed,
      company,
      links: linksFor(approvedStories),
      tagline: input.tagline,
    });
    const totalWordCount = reviewed.reduce((sum, s) => sum + s.word_count, 0);
    const overLengthIds = overLengthStoryIds(reviewed, input.targetWordCount);
    return { ...inputData, title, markdown, totalWordCount, overLengthIds };
  },
});

// ── Step 8: Human gate 2 — final draft approval ──────────────────────────────
const gate2Step = createStep({
  id: 'gate2',
  inputSchema: z.object({
    input: newsletterInputSchema,
    approvedStories: z.array(storyCandidateSchema),
    researchNotes: z.array(researchNoteSchema),
    reviewed: z.array(reviewedStorySchema),
    introOutro: introOutroSchema,
    title: z.string(),
    markdown: z.string(),
    totalWordCount: z.number(),
    overLengthIds: z.array(z.string()),
  }),
  resumeSchema: gate2ResumeSchema,
  stateSchema: newsletterStateSchema,
  suspendSchema: z.object({
    gate: z.literal('gate2'),
    message: z.string(),
    newsletterMarkdown: z.string(),
    held: z.boolean().optional(),
    quiet: z.boolean().optional(),
  }),
  outputSchema: z.object({
    input: newsletterInputSchema,
    approvedStories: z.array(storyCandidateSchema),
    reviewed: z.array(reviewedStorySchema),
    title: z.string(),
    markdown: z.string(),
    totalWordCount: z.number(),
  }),
  execute: async ({ inputData, resumeData, suspend, state, setState, runId }) => {
    const { input, approvedStories, researchNotes, title } = inputData;

    // A resumed step re-runs from the top, so prior revisions live in workflow
    // state, not local vars. Fall back to the freshly assembled inputData on the
    // first pass (no state yet).
    const working = state?.working;
    let reviewed = working?.reviewed ?? inputData.reviewed;
    let markdown = working?.markdown ?? inputData.markdown;
    let totalWordCount = working?.totalWordCount ?? inputData.totalWordCount;
    let overLengthIds = working?.overLengthIds ?? inputData.overLengthIds;
    let introOutro = working?.introOutro ?? inputData.introOutro;

    const reassemble = async (): Promise<void> => {
      const company = await fetchCompanyVars();
      markdown = assembleNewsletter({
        title,
        date: new Date(),
        intro: introOutro.intro,
        outro: introOutro.outro,
        stories: reviewed,
        company,
        links: linksFor(approvedStories),
        tagline: input.tagline,
      });
      totalWordCount = reviewed.reduce((sum, s) => sum + s.word_count, 0);
      overLengthIds = overLengthStoryIds(reviewed, input.targetWordCount);
      // Persist so a later resume ("publish", another edit) sees it.
      await setState({ working: { reviewed, markdown, totalWordCount, overLengthIds, introOutro } });
    };

    const current = () => ({ input, approvedStories, reviewed, title, markdown, totalWordCount });

    const buildAndSuspend = async (held?: boolean, quiet?: boolean): Promise<void> => {
      const message = buildGate2Message({
        stories: reviewed,
        totalWordCount,
        timeRange: input.timeRange,
        overLengthIds,
        held,
      });
      await clearWorkflowProgress(runId);
      await suspend({ gate: 'gate2' as const, message, newsletterMarkdown: markdown, held, quiet });
    };

    if (!resumeData) {
      // The pictures HQ offers for the feature image, from this issue's stories.
      await saveFeatureImageOptions(supabase as never, runId, { stories: approvedStories, researchNotes, reviewed });
      await buildAndSuspend();
      return current();
    }

    if (resumeData.decision === 'hold') {
      await buildAndSuspend(true);
      return current();
    }

    // The director's own edit, as written: no redraft, no review, no email.
    if (resumeData.decision === 'edit') {
      const edited = applyIssueEdit({ reviewed, introOutro }, resumeData);
      if (edited) {
        reviewed = edited.reviewed;
        introOutro = edited.introOutro;
        await reassemble();
      } else {
        log.warn({ runId, part: resumeData.part, storyNumber: resumeData.storyNumber }, 'edit did not fit the issue (ignored)');
      }
      await buildAndSuspend(false, true);
      return current();
    }

    if (resumeData.decision === 'revise' && resumeData.storyNumber && resumeData.instruction) {
      const idx = resumeData.storyNumber - 1;
      const target = reviewed[idx];
      if (target) {
        const story = approvedStories.find((s) => s.story_id === target.story_id);
        const note = researchNotes.find((n) => n.story_id === target.story_id);
        if (story) {
          // Re-draft just this story with the human's instruction, then re-review.
          await setWorkflowProgress(runId, 'gate2', `Revising story ${resumeData.storyNumber}…`);
          const past = await loadPastIssues(input);
          const revisedDraft = await draftStory(
            { ...story, key_points: [...story.key_points, `Human revision: ${resumeData.instruction}`] },
            note,
            input,
            past,
            approvedStories,
          );
          const reReviewed = await reviewDraft(revisedDraft, input, past, story, note);
          reviewed = reviewed.map((s, i) => (i === idx ? reReviewed : s));
          await reassemble();
        }
      }
      await buildAndSuspend();
      return current();
    }

    // decision === 'publish' → fall through to persist with the latest draft.
    return current();
  },
});

// ── Step 9: Persist & notify ──────────────────────────────────────────────────
const persistStep = createStep({
  id: 'persist',
  inputSchema: z.object({
    input: newsletterInputSchema,
    approvedStories: z.array(storyCandidateSchema),
    reviewed: z.array(reviewedStorySchema),
    title: z.string(),
    markdown: z.string(),
    totalWordCount: z.number(),
  }),
  outputSchema: newsletterCompletedSchema,
  execute: async ({ inputData, runId }) => {
    const { input, approvedStories, reviewed, title, markdown, totalWordCount } = inputData;
    await setWorkflowProgress(runId, 'persist', 'Saving to the content pipeline…');

    const { data: inserted, error } = await supabase
      .from('content_items')
      .insert({
        title,
        body: markdown,
        type: 'newsletter',
        // A draft until a director sends it and marks it posted: content_items
        // has no 'approved' status. The two gates above are the newsletter's
        // own sign-off, recorded on agent_activity below.
        status: 'draft',
        topic_tags: ['newsletter', input.timeRange],
        source: 'content_agent',
        assigned_to: input.requestedBy ?? null,
      })
      .select('id')
      .single();
    if (error) throw new Error(`Failed to insert newsletter content_item: ${error.message}`);
    const contentItemId = (inserted as { id: string }).id;

    const editorialScores: Record<string, number> = {};
    for (const s of reviewed) editorialScores[s.story_id] = s.review.overall_score;

    await supabase.from('agent_activity').insert({
      agent_name: 'charlie',
      action: 'newsletter_generated',
      status: 'approved',
      trigger_type: input.triggerSource === 'schedule' ? 'scheduled' : 'signal_message',
      workflow_run_id: runId ?? null,
      entity_type: 'content_item',
      entity_id: contentItemId,
      proposed_actions: [
        { type: 'newsletter', story_ids: approvedStories.map((s) => s.story_id) },
      ],
      approved_actions: [{ content_item_id: contentItemId }],
      approved_by: input.requestedBy ?? null,
      approved_at: new Date().toISOString(),
    } as never);

    await clearWorkflowProgress(runId);
    return { contentItemId, title, storyCount: reviewed.length, totalWordCount, editorialScores };
  },
});

export const newsletterWorkflow = createWorkflow({
  id: 'newsletter',
  inputSchema: newsletterInputSchema,
  stateSchema: newsletterStateSchema,
  // A run either persists a newsletter or bails with a no-stories diagnostic.
  outputSchema: newsletterOutputSchema,
})
  .then(retrieveStep)
  .then(selectStoriesStep)
  .then(gate1Step)
  .then(researchStep)
  .then(draftStep)
  .then(reviewStep)
  .then(assembleStep)
  .then(gate2Step)
  .then(persistStep)
  .commit();
