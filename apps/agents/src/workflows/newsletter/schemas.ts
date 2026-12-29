import { z } from 'zod';

// Zod schemas for the newsletter workflow. The spec's TypeScript types become
// the source of truth here — step input/output schemas and the structuredOutput
// schemas Rex / Charlie / the Editor return are all defined in this one place.

export const timeRangeSchema = z.enum(['week', 'fortnight', 'month']);
export type TimeRange = z.infer<typeof timeRangeSchema>;

// ── Workflow input ─────────────────────────────────────────────────────────
export const newsletterInputSchema = z.object({
  timeRange: timeRangeSchema.default('month'),
  storyCount: z.number().int().min(3).max(8).default(5),
  targetWordCount: z.number().int().min(100).max(800).default(250),
  // Stored routine action_config writes `audience_context: null` when no
  // override is given, so accept null here (not just undefined) — otherwise the
  // routine-launched run fails Zod parse at the startNewsletterRun boundary.
  audienceContext: z.string().nullish(),
  // A named publication (e.g. The Treasury Block) — its name heads the issue,
  // its tagline closes it, and its voice replaces the default advisor tone in
  // the drafting prompts. Unset = the generic BTS newsletter, as before. Nullish
  // for the same reason as audienceContext.
  publicationName: z.string().nullish(),
  tagline: z.string().nullish(),
  voice: z.string().nullish(),
  // Once the issue is saved, make it a draft campaign in Mailjet (never sent)
  // and email the director. Off unless the routine sets mailjet_handoff.
  mailjetHandoff: z.boolean().nullish(),
  // The optional "From BTS" slot in the subscriber email: a line pointing
  // readers to a paid offer. Left out of the email unless text and url are set.
  fromBts: z
    .object({
      text: z.string(),
      url: z.string(),
      label: z.string().nullish(),
      heading: z.string().nullish(),
    })
    .nullish(),
  triggerSource: z.enum(['signal', 'schedule', 'web']).default('signal'),
  requestedBy: z.string().optional(),        // team_members.id
  requestedBySignal: z.string().optional(),  // sender E.164 for gate replies
});
export type NewsletterInput = z.infer<typeof newsletterInputSchema>;

// ── Step 1: retrieval ────────────────────────────────────────────────────────
export const retrievedItemSchema = z.object({
  id: z.string(),
  // news_items is the newsletter's primary source; content_items / interactions
  // are supplementary internal context.
  source_table: z.enum(['content_items', 'interactions', 'news_items']),
  title: z.string().nullable(),
  summary: z.string().nullable(),
  body_excerpt: z.string().nullable(),
  // Source URL for news items (null for internal content) so Rex can cite it.
  url: z.string().nullable(),
  similarity_score: z.number(),
  recency_score: z.number(),
  composite_score: z.number(),
  created_at: z.string().nullable(),
});
export type RetrievedItem = z.infer<typeof retrievedItemSchema>;

// ── Step 2: story selection (Rex structuredOutput) ──────────────────────────
export const sourceLinkSchema = z.object({ title: z.string(), url: z.string() });
export type SourceLink = z.infer<typeof sourceLinkSchema>;

export const storyCandidateSchema = z.object({
  story_id: z.string(),
  working_title: z.string(),
  angle: z.string(),
  key_points: z.array(z.string()),
  source_ids: z.array(z.string()),
  relevance_score: z.number(),
  data_completeness: z.number(),
  needs_research: z.boolean(),
  research_queries: z.array(z.string()).optional(),
  rex_rationale: z.string(),
  // The news links behind the story, for its Further reading line. Always set
  // in code from the retrieved pool (attachSourceLinks), never taken from Rex.
  source_links: z.array(sourceLinkSchema).optional(),
});
export type StoryCandidate = z.infer<typeof storyCandidateSchema>;

export const storyShortlistSchema = z.object({
  candidates: z.array(storyCandidateSchema),
  recommended: z.array(z.string()),
  rex_editorial_note: z.string(),
});
export type StoryShortlist = z.infer<typeof storyShortlistSchema>;

// ── Step 4: research note (Rex structuredOutput) ────────────────────────────
export const researchNoteSchema = z.object({
  story_id: z.string(),
  sources: z.array(
    z.object({
      url: z.string(),
      title: z.string(),
      key_excerpt: z.string(),
      retrieved_at: z.string(),
    }),
  ),
  research_summary: z.string(),
  confidence: z.enum(['high', 'medium', 'low']),
});
export type ResearchNote = z.infer<typeof researchNoteSchema>;

// ── Step 5: draft (Charlie structuredOutput) ────────────────────────────────
export const storyDraftSchema = z.object({
  story_id: z.string(),
  working_title: z.string(),
  draft_title: z.string(),
  body: z.string(),
  word_count: z.number(),
  key_message: z.string(),
  sources_used: z.array(z.string()),
  charlie_note: z.string(),
});
export type StoryDraft = z.infer<typeof storyDraftSchema>;

export const introOutroSchema = z.object({
  intro: z.string(),
  outro: z.string(),
});

// ── Step 6: editorial review (Editor structuredOutput) ──────────────────────
export const editorialReviewSchema = z.object({
  story_id: z.string(),
  scores: z.object({
    voice_match: z.number(),
    audience_fit: z.number(),
    bitcoin_accuracy: z.number(),
    clarity: z.number(),
    evidence_quality: z.number(),
    length_discipline: z.number(),
  }),
  overall_score: z.number(),
  passes_gate: z.boolean(),
  critique: z.string(),
  revised_draft: z.string().optional(),
  editor_note: z.string(),
});
export type EditorialReview = z.infer<typeof editorialReviewSchema>;

// ── Gate resume payloads ─────────────────────────────────────────────────────
export const gate1ResumeSchema = z.object({
  decision: z.enum(['approve', 'adjust']),
  adjustment: z.string().optional(),
});
export type Gate1Resume = z.infer<typeof gate1ResumeSchema>;

export const gate2ResumeSchema = z.object({
  decision: z.enum(['publish', 'revise', 'hold', 'edit']),
  storyNumber: z.number().int().optional(),
  instruction: z.string().optional(),
  // A director's own edit (decision 'edit'): which part, and its new text.
  part: z.enum(['intro', 'outro', 'story']).optional(),
  title: z.string().optional(),
  body: z.string().optional(),
});
export type Gate2Resume = z.infer<typeof gate2ResumeSchema>;

// ── Gate suspend payloads (consumed by the run-result handler) ──────────────
// What HQ's review pane shows at gate 1: the shortlist in its own fields, so
// the page doesn't have to read the Signal message. Saved to
// newsletter_runs.shortlist.
export const gateShortlistSchema = z.object({
  recommended: z.array(z.string()),
  candidates: z.array(
    z.object({
      story_id: z.string(),
      working_title: z.string(),
      angle: z.string(),
      data_completeness: z.number(),
      needs_research: z.boolean(),
    }),
  ),
});
export type GateShortlist = z.infer<typeof gateShortlistSchema>;

export const gate1SuspendSchema = z.object({
  gate: z.literal('gate1'),
  message: z.string(),
  shortlist: gateShortlistSchema.optional(),
});
export const gate2SuspendSchema = z.object({
  gate: z.literal('gate2'),
  message: z.string(),
  newsletterMarkdown: z.string(),
  held: z.boolean().optional(),
  // After a director's own edit: update HQ, send no email or Signal message.
  quiet: z.boolean().optional(),
});

// A reviewed story carries the final body chosen for assembly (editor revision
// if the draft failed the gate, otherwise Charlie's draft).
export const reviewedStorySchema = z.object({
  story_id: z.string(),
  title: z.string(),
  body: z.string(),
  word_count: z.number(),
  review: editorialReviewSchema,
  // Figures in the story that its sources don't give (quality.ts), for the
  // director to check at review.
  unchecked_figures: z.array(z.string()).optional(),
});
export type ReviewedStory = z.infer<typeof reviewedStorySchema>;

// ── Workflow output ──────────────────────────────────────────────────────────
// A finished run either persisted a newsletter or short-circuited because there
// were no stories worth running. The no-stories branch never reaches a human
// gate — there's nothing to approve — so it bails with a diagnostic reason.
export const newsletterCompletedSchema = z.object({
  contentItemId: z.string(),
  title: z.string(),
  storyCount: z.number(),
  totalWordCount: z.number(),
  editorialScores: z.record(z.number()),
});
export type NewsletterCompleted = z.infer<typeof newsletterCompletedSchema>;

export const newsletterNoStoriesSchema = z.object({
  noStories: z.literal(true),
  reason: z.string(),
  timeRange: timeRangeSchema,
  candidatesFound: z.number(),
});
export type NewsletterNoStories = z.infer<typeof newsletterNoStoriesSchema>;

export const newsletterOutputSchema = z.union([
  newsletterCompletedSchema,
  newsletterNoStoriesSchema,
]);

// Workflow state. A resumed step re-executes from the top with fresh resumeData,
// so the gate-2 revision loop must persist the working draft here (not in local
// vars) to survive across resume cycles — otherwise a later "publish" would
// save the pre-revision draft.
export const newsletterStateSchema = z.object({
  working: z
    .object({
      reviewed: z.array(reviewedStorySchema),
      markdown: z.string(),
      totalWordCount: z.number(),
      overLengthIds: z.array(z.string()),
      // Set once the director edits the intro or outro by hand.
      introOutro: introOutroSchema.optional(),
    })
    .optional(),
});
