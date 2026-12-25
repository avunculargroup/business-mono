import type { ContentStatus, ImageConcept } from '@platform/shared';
import type { Paginated, QueryOptions, ReadContext } from '../context';

/** One row of the content inbox: a single draft, before it is grouped into a story. */
export interface ContentCard {
  id: string;
  slug: string;
  title: string | null;
  type: string;
  status: ContentStatus;
  scheduledFor: string | null;
  publishError: string | null;
  createdBy: string | null;
  /** Resolved from the linked campaign and social account, not stored. */
  campaignName: string | null;
  accountName: string | null;
  platform: string | null;
  /**
   * The team member who owns the linked social account, or null when the item
   * is shared: no account, or a company account with no owner. See
   * {@link ContentOwnership}.
   */
  ownerTeamMemberId: string | null;
  /** The news story the draft was written from. Variants of one story share it. */
  newsItemId: string | null;
  /** Who made it: 'charlie', 'manual', ... */
  source: string | null;
  createdAt: string;
  updatedAt: string;
  /** The body's opening paragraph, cut to {@link EXCERPT_MAX_CHARS}. Computed, not stored. */
  excerpt: string | null;
  /** A selected, live post-level image exists. */
  hasImage: boolean;
}

/** The longest excerpt a card carries. */
export const EXCERPT_MAX_CHARS = 240;

/**
 * A card's excerpt: the body up to its first blank line, at most
 * {@link EXCERPT_MAX_CHARS} characters, ending in an ellipsis when cut.
 *
 * Shared by both adapters so the live and fixture lists agree on what a row
 * shows. Null for an empty body.
 */
export function contentExcerpt(body: string | null | undefined): string | null {
  if (!body) return null;
  const first = body.trim().split(/\n\s*\n/)[0].trim();
  if (!first) return null;
  if (first.length <= EXCERPT_MAX_CHARS) return first;
  return `${first.slice(0, EXCERPT_MAX_CHARS - 1).trimEnd()}…`;
}

/** Shapes the inbox list. Filtering is the adapter's, never the page's. */
export interface ContentListOptions extends QueryOptions {
  /** Only these statuses. Omitted or empty means every status. */
  statuses?: ContentStatus[];
}

/** Item count per status, for the inbox's stage tabs. A status with no items is absent. */
export type ContentStatusCounts = Partial<Record<ContentStatus, number>>;

/** Another variant of the same story: the LinkedIn post beside the X one. */
export interface ContentSibling {
  id: string;
  slug: string;
  type: string;
  accountName: string | null;
  platform: string | null;
}

/**
 * Who may change an item: the owner of its social account
 * (`social_accounts.team_member_id`), read through the join and never parsed
 * from a display name. Both null means the item is shared — it has no account,
 * or its account has no owner (the company account) — and any team member may
 * act on it. The database enforces the same rule in a trigger.
 */
export interface ContentOwnership {
  ownerTeamMemberId: string | null;
  /** The owner's full name, for refusal copy. Null when shared. */
  ownerName: string | null;
}

/**
 * Everything the publish gate needs to decide, in one read.
 *
 * The rules and their wording stay in `app/actions/content.ts`: they are
 * user-facing copy governed by the brand voice, and a data layer is the wrong
 * place for a sentence a director reads. What lives here is the *facts* the
 * rules are evaluated against, gathered across `content_items`,
 * `social_credentials` and `platform_specs` so a fixture adapter can answer the
 * same question without reproducing three queries.
 */
export interface PublishGate extends ContentOwnership {
  status: ContentStatus;
  type: string;
  body: string | null;
  isThread: boolean;
  approvedBy: string | null;
  complianceStatus: string | null;
  socialAccountId: string | null;
  /** Null when the account has no stored credential at all. */
  credentialExpiresAt: string | null;
  /** The platform's character limit, when it publishes one. */
  maxChars: number | null;
}

/** The states that block a manual edit, and who may make one. */
export interface ContentEditGuard extends ContentOwnership {
  status: ContentStatus;
  isThread: boolean;
  /** True while the publish poller holds the row. */
  isPublishLocked: boolean;
}

export interface ThreadSegment {
  id: string;
  body: string;
}

export interface DraftFeedbackEntry {
  id: string;
  verdict: 'positive' | 'negative' | null;
  feedback: string;
  createdAt: string;
}

/** Lex's advisory verdict on an image's alt text. */
export interface ContentImageVerdict {
  classification: string;
  rationale: string;
  checkedAt: string | null;
}

/**
 * An image on a draft. A run renders up to three candidates (one generation
 * group each, sharing a candidate set); exactly one is selected, and the
 * selected one is the draft's image everywhere it is consumed. An AI image also
 * carries its provenance — the concept, the exact prompt sent, the canon
 * version, model and cost — so the page can say exactly what produced it.
 */
export interface ContentImage {
  id: string;
  source: 'upload' | 'ai_generated';
  /** The platform crop, marked. What gets posted. */
  storagePath: string;
  /** The unmarked render, for promoting to a style anchor and recomposing. Null for uploads. */
  masterPath: string | null;
  /** The unmarked render's shape: '1:1' for a headline card's square art. Null for uploads. */
  artAspect: '1:1' | '16:9' | null;
  /** 'headline' (square art beside a headline set by code) or 'image_only'. Null for older rows and uploads. */
  cardType: 'headline' | 'image_only' | null;
  /** The headline printed on the card, or null. */
  headline: string | null;
  /** The label above the headline (REGULATION, TREASURY, ...), or null. */
  kicker: string | null;
  /** Lex's advisory verdict on the headline; null with no headline, or while it is checked. */
  headlineVerdict: ContentImageVerdict | null;
  /** Shared by every crop of one render; regenerate and remove act on it. */
  generationGroupId: string | null;
  altText: string | null;
  platformCrop: string | null;
  /** The concept it was rendered from (canon v1.1+); null for v1.0 images and uploads. */
  brief: ImageConcept | null;
  /** The idea the image carries, shown so a founder judges the idea and not just the drawing. */
  tension: string | null;
  /** Canon v1.1+ layout key. */
  layout: string | null;
  /** Canon v1.0 motif key, for images made before v1.1. */
  motifKey: string | null;
  /** The reviewer's one-line note on the idea; null before the reviewer, on a fallback, or for a founder's own brief. */
  reviewNote: string | null;
  /** Shared by every candidate of one run; null for images made before candidates. */
  candidateSetId: string | null;
  candidateIndex: number | null;
  isSelected: boolean;
  assembledPrompt: string | null;
  brandVisualVersion: string | null;
  modelId: string | null;
  costUsd: number | null;
  isStyleAnchor: boolean;
  altTextVerdict: ContentImageVerdict | null;
  createdAt: string;
}

/** The newest founder image action on a draft, so the page can show progress. */
export interface ContentImageRequest {
  id: string;
  action: 'regenerate' | 'render_brief' | 'recheck_alt_text' | 'recompose';
  status: 'pending' | 'working' | 'done' | 'failed';
  error: string | null;
  createdAt: string;
}

/**
 * A draft on its own page: the item, its segments, the feedback already left on
 * it, and the platform's character limit.
 *
 * Assembled in one read. The page ran four queries, three of them conditional
 * on what the first returned — a thread has segments, a social draft has
 * feedback, a LinkedIn post has a limit.
 */
export interface ContentDetail extends ContentOwnership {
  id: string;
  slug: string;
  title: string | null;
  type: string;
  status: ContentStatus;
  body: string | null;
  isThread: boolean;
  socialAccountId: string | null;
  scheduledFor: string | null;
  publishedAt: string | null;
  publishError: string | null;
  createdAt: string;
  updatedAt: string;
  threadSegments: ThreadSegment[];
  priorFeedback: DraftFeedbackEntry[];
  maxChars: number | null;
  /** The selected image. Never an unselected candidate. */
  image: ContentImage | null;
  /** The other live candidates of the draft's current run, in brief order. */
  imageCandidates: ContentImage[];
  latestImageRequest: ContentImageRequest | null;
  /** Who made it: 'charlie', 'manual', ... */
  source: string | null;
  accountName: string | null;
  platform: string | null;
  /** The team member who signed it off by scheduling or marking it posted, and when. */
  approvedBy: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  /** Lex's verdict ('pending', 'cleared', 'flagged') and its reason. */
  complianceStatus: string | null;
  complianceRationale: string | null;
  newsItemId: string | null;
  /** Other items written from the same story, oldest first. Empty with no story. */
  siblings: ContentSibling[];
}

/** The copy-to-clipboard surface a social-draft email links to. */
export interface SocialDraftCopy {
  title: string | null;
  platform: 'linkedin' | 'twitter_x';
  accountName: string | null;
  body: string | null;
  isThread: boolean;
  segments: string[];
  disclaimerText: string | null;
  /** The selected image's marked platform crop to download, when the draft has one. */
  image: { storagePath: string; altText: string | null; headline: string | null } | null;
}

export interface NewContentItem {
  title: string;
  type: string;
  body: string | null;
  status: ContentStatus;
  scheduledFor: string | null;
  authorId: string | null;
}

export interface ContentRepository {
  /** The inbox list, newest first, optionally narrowed to some statuses. */
  listCards(ctx: ReadContext, opts?: ContentListOptions): Promise<Paginated<ContentCard>>;

  /** How many items sit in each status. One grouped read. */
  countByStatus(ctx: ReadContext): Promise<ContentStatusCounts>;

  /**
   * One draft with everything its page renders, or null.
   *
   * Takes an id *or* a slug: which column to match is the adapter's business,
   * not the page's.
   */
  getDetail(ctx: ReadContext, idOrSlug: string): Promise<ContentDetail | null>;

  /** Null when the item is gone or is not a social draft. */
  getSocialDraftCopy(ctx: ReadContext, id: string): Promise<SocialDraftCopy | null>;

  /** Null when the item is gone, so the caller can say so in its own words. */
  getPublishGate(ctx: ReadContext, id: string): Promise<PublishGate | null>;
  getEditGuard(ctx: ReadContext, id: string): Promise<ContentEditGuard | null>;

  createItem(input: NewContentItem): Promise<void>;

  /**
   * Save a manual edit.
   *
   * Resets compliance to pending for an account- or campaign-linked draft, so
   * the recheck listener re-runs Lex. That is an invariant, not a caller's
   * choice — a cleared verdict must not survive an edit — so the adapter
   * decides it from the row rather than taking a flag.
   */
  updateBody(id: string, input: { title?: string; body: string }): Promise<void>;

  setStatus(id: string, status: ContentStatus): Promise<void>;

  /**
   * Move a draft into the publish queue, or move a scheduled post to a new time.
   *
   * Scheduling is the sign-off: the same update stamps `approved_by` with the
   * bound principal and `approved_at` with now. The principal comes from the
   * bundle, never an argument, so a caller cannot sign off as someone else.
   * Gates are the caller's.
   */
  schedule(id: string, when: Date): Promise<void>;

  /**
   * Take a scheduled post back to draft: clears the time and the sign-off.
   * Compliance is left as it is — an edit resets it through {@link updateBody}.
   */
  unschedule(id: string): Promise<void>;

  /**
   * Record a post published by hand (X, newsletter, email, blog): status
   * published, signed off by the bound principal, `published_at` now.
   * Gates are the caller's.
   */
  markPosted(id: string): Promise<void>;

  /**
   * Record feedback on a generated social draft.
   *
   * Returns false when the draft has no social account — feedback on one
   * cannot improve future posts, and the caller words that refusal. The
   * denormalised platform and post form, and the snapshot of the draft text
   * (thread segments joined), are the adapter's: they exist so the agents-side
   * distiller needs no joins, which is a fact about the data rather than about
   * the page. Who left the feedback comes from the bound principal.
   */
  addDraftFeedback(
    contentItemId: string,
    input: { feedback: string; verdict?: 'positive' | 'negative' },
  ): Promise<boolean>;
}
