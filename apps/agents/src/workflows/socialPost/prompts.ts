import type { Platform, FormatConfigCtx } from '../variant/schemas.js';
import { platformFormatRules } from '../variant/prompts.js';
import type { StoryCandidate } from './select.js';
import { SOCIAL_POST_FORMS, type SocialPostForm } from './forms.js';
import { buildRepetitionBlock, type CoveredStory } from './history.js';

/** How hard to lean on brevity today — a soft nudge, varied per run. Platform
 *  hard limits (char ceiling) always win regardless. */
export type LengthTarget = 'short' | 'standard' | 'punchy';

const LENGTH_NUDGE: Record<LengthTarget, string> = {
  short:
    'Length today: lean SHORT. A couple of tight, confident lines beats a fully-developed post — an unhedged short post reads human. Do not pad to fill space, and do not force a takeaway.',
  punchy:
    'Length today: keep it PUNCHY and economical. Cut every sentence that is not earning its place; no windup, no summary line.',
  standard: '',
};

// Pure prompt builders for the social_post_from_news routine. The platform format
// rules, char helpers and Lex prompt are reused verbatim from the campaign variant
// workflow (../variant/prompts.js) — the only thing that differs here is the
// source of the idea (a news story + an editor-chosen form, not a campaign beat).
// Kept pure so they can be unit-tested without agents or the DB.

const NO_TOOL_INSTRUCTION =
  'Return ONLY the structured object. Do not call any tool (no persist_content_draft, no supabase tools) — persistence happens later.';

/** A platform_specs row, the subset the prompt needs. */
export interface PlatformSpecLite {
  platform: Platform;
  max_chars: number;
  max_thread_segments?: number | null;
  hashtag_guidance?: string | null;
}

const PLATFORM_LABEL: Record<Platform, string> = {
  twitter_x: 'X (Twitter)',
  linkedin: 'LinkedIn',
};

/** One candidate rendered for the editor's selection prompt. */
function candidateLine(c: StoryCandidate, index: number): string {
  const fresh = c.new_points.length ? `\n   new: ${c.new_points.slice(0, 3).join(' · ')}` : '';
  const context = c.context_points.length ? `\n   context: ${c.context_points.slice(0, 2).join(' · ')}` : '';
  const points = fresh + context;
  const tags = c.topic_tags.length ? `\n   topics: ${c.topic_tags.join(', ')}` : '';
  return `${index}. ${c.title}\n   source: ${c.source_name} | category: ${c.category} | published: ${
    c.published_at ?? 'unknown'
  }\n   summary: ${c.summary.slice(0, 320)}${points}${tags}`;
}

/**
 * The editor picks the single best-fit story for THIS founder and the post form.
 * The founder's resolved voice block is the fit signal — the editor weighs which
 * story this particular founder is best placed to post about, in their voice.
 * `recentForms` (most-recent first) biases the pick toward variety so the feed
 * does not settle into one repeated shape.
 */
export function buildEditorSelectionPrompt(
  candidates: StoryCandidate[],
  voiceBlock: string,
  founderName: string,
  recentForms: SocialPostForm[] = [],
  guidelines: string[] = [],
  coveredStories: CoveredStory[] = [],
  blockedForm: SocialPostForm | null = null,
): string {
  const lines = candidates.map((c, i) => candidateLine(c, i)).join('\n\n');
  const formOptions = Object.entries(SOCIAL_POST_FORMS)
    .map(([key, def]) => `- **${key}** — ${def.editorDesc}`)
    .join('\n');
  const rotation = recentForms.length
    ? `\n\nRecently used forms on this account (most recent first): ${recentForms.join(
        ', ',
      )}. Prefer variety — bias away from these unless a different form would clearly serve this story worse. Humans post shapes, not templates.`
    : '';
  const noRepeatForm = blockedForm
    ? `\n\nDo NOT choose **${blockedForm}** today: it was the form of each of the last few posts.`
    : '';
  const alreadyCovered = coveredStories.length
    ? `\n\n## Already posted about recently
${founderName} has already posted about the stories below. Do NOT pick a candidate about the same event or subject, even from a different outlet or with a new angle — readers see it as the same post again. Pick a different subject.
${coveredStories.map((c) => `- ${c.title}`).join('\n')}`
    : '';
  const standingFeedback = guidelines.length
    ? `\n\n## Standing feedback from ${founderName}
${founderName} has given this standing feedback on past drafts — weigh it when picking the story and form:
${guidelines.map((g) => `- ${g}`).join('\n')}`
    : '';
  return `You are choosing one Bitcoin/treasury news story for ${founderName} to post about today, and the form their post should take.

Pick the SINGLE story from the candidates below that best fits ${founderName}'s individual voice and the topics they are credible on — not simply the highest-ranked story. Then choose the post form:
${formOptions}${rotation}${noRepeatForm}

Return the verbatim candidate index, the form, and a one-line rationale.

## ${founderName}'s voice (the fit signal)
${voiceBlock}${standingFeedback}${alreadyCovered}

## Candidates
${lines}`;
}

/**
 * The founder's standing writing rules for social posts (LinkedIn best practice,
 * applied to X where they fit). They sit after the platform notes and above the
 * brand voice, and win over both where they disagree: the shared campaign
 * platform rules (1,200–2,500 characters, hashtags at the end) and the
 * platform_specs hashtag guidance were written before these rules.
 */
export function writingRules(platform: Platform, founderName: string): string {
  const common = [
    `- Hook: the first two lines carry the most surprising true fact in the story. Never announce the form ("here's my contrarian take", "hot take", "unpopular opinion"); just say the thing.`,
    `- One clear idea per post, with a practical lesson a CFO, treasurer or board member could act on.`,
    `- Show expertise by explaining why it happened and what it means, not by claiming credentials.`,
    `- Check every figure, date and quote against the story above, and say what the source says. Never imply the source said something it didn't.`,
    `- Bring bitcoin in only when the story is actually about bitcoin. Do not bolt a bitcoin angle onto a story that has none.`,
    `- No engagement bait: no "Agree?", "Comment YES", "Tag someone", asks to like, share or repost, and no closing question asked only to get comments.`,
    `- No hype words (revolutionary, game-changing, unprecedented, skyrocketing, massive, to the moon) and no em-dashes or en-dashes. Use full stops and commas.`,
    `- Hashtags: 3 at most, or none.`,
    `- Put the source link on its own line at the very end, never in the middle of the post.`,
  ];
  const linkedin = [
    `- Short paragraphs of one to three sentences. About 200 words at most; this beats the character aim in the formatting notes above.`,
    `- Bullets only for 2 to 4 parallel takeaways. Otherwise write prose.`,
  ];
  const lines = platform === 'linkedin' ? [...common, ...linkedin] : common;
  return `## Writing rules (${founderName}'s, for every post)
These win over the formatting notes above and the brand voice below wherever they disagree.
${lines.join('\n')}`;
}

/**
 * Build Charlie's generation prompt for one platform, given the chosen story and
 * form. Reuses the campaign platform-format rules so LinkedIn/X conventions stay
 * identical across the two features. Charlie decides is_thread (X teaching posts
 * often suit a thread); LinkedIn is always a single post.
 */
export function buildSocialPostPrompt(params: {
  story: StoryCandidate;
  form: SocialPostForm;
  platform: Platform;
  platformSpec: PlatformSpecLite;
  voiceBlock: string;
  formatConfig?: FormatConfigCtx;
  founderName: string;
  /** Openers used on recent drafts for this account — Charlie must not reuse them. */
  recentOpenings?: string[];
  /** Phrases recent drafts for this account kept reusing — Charlie must avoid them. */
  repeatedPhrases?: string[];
  /** Soft brevity nudge for the day; platform hard limits still win. */
  lengthTarget?: LengthTarget;
  /** Retrieved opener/closer exemplars — how this founder tends to open and close. */
  cadenceBlock?: string;
  /** Rendered standing-feedback guidelines block (buildGuidelinesBlock). */
  guidelinesBlock?: string;
  /** When set, a rewrite pass: fix the named AI-tells while keeping story/form/voice. */
  rewriteInstruction?: string;
}): string {
  const {
    story,
    form,
    platform,
    platformSpec,
    voiceBlock,
    formatConfig,
    founderName,
    recentOpenings = [],
    repeatedPhrases = [],
    lengthTarget = 'standard',
    cadenceBlock = '',
    guidelinesBlock = '',
    rewriteInstruction,
  } = params;
  const label = PLATFORM_LABEL[platform];
  const allowThread = platform === 'twitter_x' && formatConfig?.thread_style !== 'single-only';

  const formBlock = SOCIAL_POST_FORMS[form].generateInstruction;
  const repetitionBlock = buildRepetitionBlock(recentOpenings, repeatedPhrases);
  const lengthNudge = LENGTH_NUDGE[lengthTarget];

  const formatBlock = allowThread
    ? `Format: a SINGLE post OR an X THREAD — choose what the form needs (teaching often suits a short thread). For a thread, set is_thread = true, put ordered segments in \`segments\` (each at or under ${platformSpec.max_chars} characters${
        platformSpec.max_thread_segments ? `, max ${platformSpec.max_thread_segments} segments` : ''
      }), and a one-line lead in \`body\`; do not number segments yourself. For a single post, set is_thread = false, leave \`segments\` empty, and put the full copy in \`body\` at or under ${platformSpec.max_chars} characters.`
    : `Format: a SINGLE ${label} post. Set is_thread = false, leave \`segments\` empty, and put the full copy in \`body\`, at or under ${platformSpec.max_chars} characters.`;

  const points =
    (story.new_points.length ? `\nNew in this story:\n- ${story.new_points.join('\n- ')}` : '') +
    (story.context_points.length ? `\nContext (earlier facts and views):\n- ${story.context_points.join('\n- ')}` : '');

  const hookBlock = `## Hook — open on what is new
The opening line must state one of the points under "New in this story". Context points are older facts or someone's view: they may explain or support the post, but never open it and never present them as today's news.`;

  const groundingBlock = `## Grounding (make it concrete)
Anchor the post in at least one hard specific from the story — a number, name, date, or figure from the points above. Concrete beats general: avoid vague filler like "many Australian businesses are exploring…".`;

  const rewriteBlock = rewriteInstruction
    ? `## Rewrite — fix these AI-tells
The previous draft read as machine-written. Rewrite it addressing each point below, keeping the same story, form, and voice:
${rewriteInstruction}

`
    : '';

  return `You are writing one ${label} post for ${founderName}, a co-founder of BTS, in their personal voice.

## The story
Title: ${story.title}
Source: ${story.source_name}
Summary: ${story.summary}${points}
Link: ${story.url}

## ${formBlock}
${lengthNudge ? `\n${lengthNudge}\n` : ''}
## ${formatBlock}

## ${label} formatting (platform mechanics)
${platformFormatRules(platform, platformSpec, allowThread && form === 'teach', formatConfig ?? null)}
${repetitionBlock ? `\n${repetitionBlock}\n` : ''}${guidelinesBlock ? `\n${guidelinesBlock}\n` : ''}
${hookBlock}

${groundingBlock}

## Sourcing
- Write the post as ${founderName}'s own, not a news report. Name the source where you use its facts.

${writingRules(platform, founderName)}

${rewriteBlock}## Brand voice — authoritative for this post
The brand voice below is ${founderName}'s voice for this account and governs persona, tone, vocabulary (use and avoid), signature devices, format and length, topic policy, and the Bitcoin capitalisation rule. Follow it exactly. Where it conflicts with the platform notes above, the voice wins on style; the platform's hard limits (char ceiling, fold) still stand. The writing rules above win over both wherever they disagree.

${voiceBlock}
${cadenceBlock ? `\n${cadenceBlock}\n` : ''}
${NO_TOOL_INSTRUCTION}`;
}
