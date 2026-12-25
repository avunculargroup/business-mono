import { SOCIAL_POST_FORMS, type SocialPostForm } from './forms.js';

// Anti-repetition + form-history helpers for the social_post_from_news routine.
// Before drafting, the handler reads an account's recent content_items drafts; these
// pure helpers turn those rows into (a) the opening lines Charlie must not reuse, and
// (b) the forms recently used on that account, so the editor can bias toward variety.
// Kept pure so they can be unit-tested without the DB.

/** The recent-draft fields the anti-repetition + rotation logic needs. */
export interface RecentPost {
  title: string | null;
  body: string | null;
  is_thread: boolean;
  post_form: string | null;
  created_at: string;
  /** The news_items row the post was drafted from (null for older/manual rows). */
  news_item_id: string | null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

/**
 * Map raw content_items rows to RecentPost, tolerating a null/non-array `rows`
 * (the fake Supabase and a genuinely empty account both yield those) and missing
 * fields. Never throws — a bad read degrades to "no history", not a failed run.
 */
export function toRecentPosts(rows: unknown): RecentPost[] {
  if (!Array.isArray(rows)) return [];
  return (rows as Row[]).map((r) => ({
    title: (r?.title as string | null) ?? null,
    body: (r?.body as string | null) ?? null,
    is_thread: Boolean(r?.is_thread),
    post_form: (r?.post_form as string | null) ?? null,
    created_at: (r?.created_at as string | null) ?? '',
    news_item_id: (r?.news_item_id as string | null) ?? null,
  }));
}

/** The opener a reader sees: the first non-empty line of the body (the thread lead
 *  for a thread), falling back to the title. Collapsed, trimmed, capped. */
function openingLineOf(post: RecentPost): string {
  const source = (post.body && post.body.trim().length > 0 ? post.body : post.title) ?? '';
  const firstLine = source
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  if (!firstLine) return '';
  const collapsed = firstLine.replace(/\s+/g, ' ').trim();
  return collapsed.length > 140 ? `${collapsed.slice(0, 140)}…` : collapsed;
}

/**
 * The distinct opening lines across recent posts, most-recent first (the caller
 * passes rows already ordered newest-first), deduped case-insensitively and capped.
 */
export function extractOpeningLines(posts: RecentPost[], max = 10): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const post of posts) {
    const opener = openingLineOf(post);
    if (!opener) continue;
    const key = opener.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(opener);
    if (out.length >= max) break;
  }
  return out;
}

/** The instruction block that bans reusing recent openers and recent stock
 *  phrases. Empty when there is neither. */
export function buildRepetitionBlock(openings: string[], phrases: string[] = []): string {
  if (openings.length === 0 && phrases.length === 0) return '';
  const parts = ['## Do not repeat yourself'];
  if (openings.length > 0) {
    parts.push(`You have recently opened posts for this account with the lines below. Do NOT reuse these openers, and do NOT reach for their phrasing or sentence shape — find a genuinely different way in.
${openings.map((o) => `- ${o}`).join('\n')}`);
  }
  if (phrases.length > 0) {
    parts.push(`These phrases have turned up in more than one recent post. Do NOT use them, or a close variant, in this post:
${phrases.map((p) => `- ${p}`).join('\n')}`);
  }
  return parts.join('\n');
}

/**
 * The forms recently used on this account, most-recent first, unique and capped —
 * unknown/null values are ignored so a stray string never poisons the bias.
 */
export function recentForms(posts: RecentPost[], max = 4): SocialPostForm[] {
  const out: SocialPostForm[] = [];
  const seen = new Set<SocialPostForm>();
  for (const post of posts) {
    const f = post.post_form;
    if (f && f in SOCIAL_POST_FORMS && !seen.has(f as SocialPostForm)) {
      seen.add(f as SocialPostForm);
      out.push(f as SocialPostForm);
      if (out.length >= max) break;
    }
  }
  return out;
}

/**
 * The form to rule out today: the one used on each of the last `run` posts, so
 * the same shape never runs three days straight. Null when the recent posts
 * already vary (or there are too few to tell).
 */
export function blockedForm(posts: RecentPost[], run = 2): SocialPostForm | null {
  if (posts.length < run) return null;
  const first = posts[0]!.post_form;
  if (!first || !(first in SOCIAL_POST_FORMS)) return null;
  return posts.slice(0, run).every((p) => p.post_form === first) ? (first as SocialPostForm) : null;
}

/** A story already posted about: what the editor and the topic check need. */
export interface CoveredStory {
  id: string;
  title: string;
  topic_tags: string[];
}

/** Fold tag spelling variants together ("RBA gold sales" / "rba-gold-sale"). */
function normalizeTag(tag: string): string {
  return tag
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, '-')
    .split('-')
    .map((w) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w))
    .join('-');
}

/** Shared tags at or above which two stories count as the same subject. */
export const SAME_SUBJECT_MIN_SHARED_TAGS = 3;

/**
 * Is this candidate the same story, or the same subject, as one posted recently?
 * Same news item, or at least SAME_SUBJECT_MIN_SHARED_TAGS shared topic tags —
 * three outlets' takes on one event share their core tags even when the
 * headlines differ, which is how one RBA gold sale became three days of posts.
 */
export function isRecentlyCovered(
  candidate: { id: string; topic_tags: string[] },
  covered: CoveredStory[],
): boolean {
  const tags = new Set(candidate.topic_tags.map(normalizeTag));
  return covered.some((c) => {
    if (c.id === candidate.id) return true;
    let shared = 0;
    for (const t of new Set(c.topic_tags.map(normalizeTag))) if (tags.has(t)) shared += 1;
    return shared >= SAME_SUBJECT_MIN_SHARED_TAGS;
  });
}

const STOPWORDS = new Set(
  (
    'a an the and or but if of to in on at by for with from as is are was were be been it its this that these those ' +
    'you your we our they their he she his her i me my not no so than then there here what when why how who which ' +
    'just only also into over about more most less very can will would could should may might has have had do does ' +
    'did all any some one two up out now still even'
  ).split(' '),
);

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .split(/[^a-z0-9']+/)
    .map((w) => w.replace(/^'+|'+$/g, ''))
    .filter((w) => w.length > 0);
}

/**
 * Two-word phrases (both words carrying meaning) that recent posts used across at
 * least two different stories, most-used first and capped — the catchphrases a
 * feed starts to lean on ("measuring stick"). Counting stories, not posts, keeps
 * one story's own terms out when it was posted twice. A phrase that appears in
 * today's story is left out too: if the story is about per capita GDP, "per
 * capita" is fair game.
 */
export function repeatedPhrases(posts: RecentPost[], storyText: string, max = 8): string[] {
  const story = ` ${words(storyText).join(' ')} `;
  const storiesByPhrase = new Map<string, Set<string>>();
  posts.forEach((post, i) => {
    const storyKey = post.news_item_id ?? `post-${i}`;
    const w = words(`${post.title ?? ''}\n${post.body ?? ''}`);
    const inPost = new Set<string>();
    for (let i = 0; i + 1 < w.length; i += 1) {
      const a = w[i]!;
      const b = w[i + 1]!;
      if (a.length < 3 || b.length < 3 || STOPWORDS.has(a) || STOPWORDS.has(b)) continue;
      inPost.add(`${a} ${b}`);
    }
    for (const p of inPost) {
      const stories = storiesByPhrase.get(p) ?? new Set<string>();
      stories.add(storyKey);
      storiesByPhrase.set(p, stories);
    }
  });
  return [...storiesByPhrase.entries()]
    .map(([p, stories]) => [p, stories.size] as const)
    .filter(([p, n]) => n >= 2 && !story.includes(` ${p} `))
    .sort((x, y) => y[1] - x[1])
    .slice(0, max)
    .map(([p]) => p);
}
