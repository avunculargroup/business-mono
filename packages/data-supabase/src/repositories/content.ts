import type { ContentStatus } from '@platform/shared';
import type {
  ContentCard,
  ContentDetail,
  ContentEditGuard,
  ContentImage,
  ContentImageRequest,
  ContentListOptions,
  ContentOwnership,
  ContentRepository,
  ContentSibling,
  ContentStatusCounts,
  NewContentItem,
  Paginated,
  DraftFeedbackEntry,
  PublishGate,
  ReadContext,
  SocialDraftCopy,
  ThreadSegment,
} from '@platform/data';
import { contentExcerpt } from '@platform/data';
import { readStoredBrief } from '@platform/shared';
import type { SupabaseAdapterContext } from '../adapterContext';

/**
 * The inbox's columns, with the campaign and account names embedded, and the
 * draft's post-level image rows embedded too so `hasImage` costs no second read.
 * The body is read only to cut the excerpt from; it never leaves the adapter.
 *
 * One unbroken literal — see the note in `research.ts` about `supabase-js`
 * parsing this at the type level.
 */
const CARD_COLUMNS =
  'id, slug, title, type, status, body, source, news_item_id, created_at, updated_at, scheduled_for, publish_error, created_by, campaign_id, social_account_id, campaigns(name), social_accounts(display_name, platform, team_member_id), content_images(is_selected, review_outcome, thread_segment_id)' as const;

/**
 * The owner of an item is the owner of its social account. Two foreign keys
 * from social_accounts reach team_members (team_member_id and created_by), so
 * the embed names the one it means.
 */
const GATE_COLUMNS =
  'status, type, body, approved_by, compliance_status, is_thread, social_account_id, social_accounts(team_member_id, owner:team_members!social_accounts_team_member_id_fkey(full_name))' as const;

const EDIT_GUARD_COLUMNS =
  'status, is_thread, campaign_id, social_account_id, publish_locked_at, social_accounts(team_member_id, owner:team_members!social_accounts_team_member_id_fkey(full_name))' as const;

const DETAIL_COLUMNS =
  'id, slug, title, type, status, body, source, is_thread, social_account_id, scheduled_for, published_at, publish_error, created_at, updated_at, compliance_status, compliance_rationale, news_item_id, approved_by, approved_at, social_accounts(display_name, platform, team_member_id, owner:team_members!social_accounts_team_member_id_fkey(full_name)), approver:team_members!content_items_approved_by_fkey(full_name)' as const;

/** The account embed the gate, the guard and the detail read ownership from. */
type OwnerEmbed = {
  team_member_id: string | null;
  owner?: { full_name: string | null } | null;
} | null;

/** Ownership from the embedded account. No account, or no owner on it, is shared. */
function toOwnership(account: OwnerEmbed | undefined): ContentOwnership {
  const ownerTeamMemberId = account?.team_member_id ?? null;
  return {
    ownerTeamMemberId,
    ownerName: ownerTeamMemberId ? (account?.owner?.full_name ?? null) : null,
  };
}

/** The excerpt the distiller reads. Long enough to judge, short enough to store. */
const EXCERPT_MAX = 500;

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

const IMAGE_COLUMNS =
  'id, source, storage_path, generation_group_id, candidate_set_id, candidate_index, is_selected, alt_text, platform_crop, image_brief, assembled_prompt, brand_visual_version, model_id, cost_usd, is_style_anchor, alt_text_verdict, review_outcome, created_at, card_type, headline, kicker, headline_verdict, master_path' as const;

/** Before master_path was stored, the unmarked master sat beside its crops as a 16:9 file. */
const MASTER_FILE = 'master-16x9.png';

type ImageRow = {
  id: string;
  source: string;
  storage_path: string;
  generation_group_id: string | null;
  candidate_set_id: string | null;
  candidate_index: number | null;
  is_selected: boolean;
  alt_text: string | null;
  platform_crop: string | null;
  image_brief: unknown;
  assembled_prompt: string | null;
  brand_visual_version: string | null;
  model_id: string | null;
  cost_usd: number | null;
  is_style_anchor: boolean;
  alt_text_verdict: unknown;
  review_outcome: string | null;
  created_at: string;
  card_type: string | null;
  headline: string | null;
  kicker: string | null;
  headline_verdict: unknown;
  master_path: string | null;
};

function toVerdict(v: unknown): ContentImage['altTextVerdict'] {
  const verdict = v as { classification?: unknown; rationale?: unknown; checked_at?: unknown } | null;
  return verdict && typeof verdict.classification === 'string'
    ? {
        classification: verdict.classification,
        rationale: typeof verdict.rationale === 'string' ? verdict.rationale : '',
        checkedAt: typeof verdict.checked_at === 'string' ? verdict.checked_at : null,
      }
    : null;
}

function toContentImage(row: ImageRow): ContentImage {
  const ai = row.source === 'ai_generated';
  const slash = row.storage_path.lastIndexOf('/');
  const masterPath =
    ai && row.generation_group_id
      ? (row.master_path ?? (slash > 0 ? `${row.storage_path.slice(0, slash)}/${MASTER_FILE}` : null))
      : null;
  // Two stored shapes: one concept (canon v1.1+) or a v1.0 motif brief.
  const brief = readStoredBrief(row.image_brief);
  return {
    id: row.id,
    source: ai ? 'ai_generated' : 'upload',
    storagePath: row.storage_path,
    masterPath,
    artAspect: masterPath ? (masterPath.endsWith('master-1x1.png') ? '1:1' : '16:9') : null,
    cardType: row.card_type === 'headline' || row.card_type === 'image_only' ? row.card_type : null,
    headline: row.headline ?? null,
    kicker: row.kicker ?? null,
    headlineVerdict: toVerdict(row.headline_verdict),
    generationGroupId: row.generation_group_id,
    altText: row.alt_text,
    platformCrop: row.platform_crop,
    brief: brief?.concept ?? null,
    tension: brief?.tension ?? null,
    layout: brief?.layout ?? null,
    motifKey: brief?.motifKey ?? null,
    reviewNote: brief?.review?.note || null,
    candidateSetId: row.candidate_set_id,
    candidateIndex: row.candidate_index,
    isSelected: row.is_selected !== false,
    assembledPrompt: row.assembled_prompt,
    brandVisualVersion: row.brand_visual_version,
    modelId: row.model_id,
    // NUMERIC can arrive as a string from PostgREST.
    costUsd: row.cost_usd === null ? null : Number(row.cost_usd),
    isStyleAnchor: row.is_style_anchor,
    altTextVerdict: toVerdict(row.alt_text_verdict),
    createdAt: row.created_at,
  };
}

interface DraftImages {
  /** The selected image, or null. Never an unselected candidate. */
  image: ContentImage | null;
  /** The other live candidates of the draft's current run, in brief order. */
  candidates: ContentImage[];
}

const isLive = (r: Pick<ImageRow, 'review_outcome'>) => r.review_outcome !== 'removed' && r.review_outcome !== 'regenerated';

/**
 * Split a draft's post-level image rows (newest first) into the selected image
 * and the other live candidates of its current run. Retired rows (regenerated,
 * removed) stay in the table as the review signal, so the filter is here rather
 * than in a delete. Pure, so the selection rules are tested on their own.
 */
function splitDraftImages(rows: ImageRow[]): DraftImages {
  const live = rows.filter(isLive);
  const selected = live.find((r) => r.is_selected !== false) ?? null;
  // With no selection (the founder removed it), the newest set's candidates still show.
  const setId = selected?.candidate_set_id ?? live[0]?.candidate_set_id ?? null;
  const candidates = setId
    ? live
        .filter((r) => r.candidate_set_id === setId && r.id !== selected?.id && r.is_selected === false)
        .sort((x, y) => (x.candidate_index ?? 0) - (y.candidate_index ?? 0))
    : [];
  return { image: selected ? toContentImage(selected) : null, candidates: candidates.map(toContentImage) };
}

async function readDraftImages(
  client: SupabaseAdapterContext['client'],
  contentItemId: string,
): Promise<DraftImages> {
  const { data, error } = await client
    .from('content_images')
    .select(IMAGE_COLUMNS)
    .eq('content_item_id', contentItemId)
    .is('thread_segment_id', null)
    .order('created_at', { ascending: false })
    .limit(30);

  if (error) throw error;
  return splitDraftImages((data ?? []) as ImageRow[]);
}

async function readLatestImageRequest(
  client: SupabaseAdapterContext['client'],
  contentItemId: string,
): Promise<ContentImageRequest | null> {
  const { data, error } = await client
    .from('content_image_requests')
    .select('id, action, status, error, created_at')
    .eq('content_item_id', contentItemId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;
  return {
    id: data.id,
    action: data.action as ContentImageRequest['action'],
    status: data.status as ContentImageRequest['status'],
    error: data.error,
    createdAt: data.created_at,
  };
}

async function readThreadSegments(
  client: SupabaseAdapterContext['client'],
  contentItemId: string,
): Promise<ThreadSegment[]> {
  const { data, error } = await client
    .from('thread_segments')
    .select('id, body')
    .eq('content_item_id', contentItemId)
    .order('sequence', { ascending: true });

  if (error) throw error;
  return data ?? [];
}

async function readDraftFeedback(
  client: SupabaseAdapterContext['client'],
  contentItemId: string,
): Promise<DraftFeedbackEntry[]> {
  const { data, error } = await client
    .from('content_feedback')
    .select('id, verdict, feedback, created_at')
    .eq('content_item_id', contentItemId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: row.id,
    verdict: row.verdict as DraftFeedbackEntry['verdict'],
    feedback: row.feedback,
    createdAt: row.created_at,
  }));
}

async function readSiblings(
  client: SupabaseAdapterContext['client'],
  item: { id: string; news_item_id: string | null },
): Promise<ContentSibling[]> {
  if (!item.news_item_id) return [];
  const { data, error } = await client
    .from('content_items')
    .select('id, slug, type, social_accounts(display_name, platform)')
    .eq('news_item_id', item.news_item_id)
    .neq('id', item.id)
    .order('created_at', { ascending: true });

  if (error) throw error;
  return ((data ?? []) as unknown as Array<{
    id: string;
    slug: string;
    type: string;
    social_accounts: { display_name: string | null; platform: string | null } | null;
  }>).map((row) => ({
    id: row.id,
    slug: row.slug,
    type: row.type,
    accountName: row.social_accounts?.display_name ?? null,
    platform: row.social_accounts?.platform ?? null,
  }));
}

/** The list has never paged; one stage of the inbox renders whole. */
const CARD_LIMIT = 500;

type CardRow = {
  id: string;
  slug: string;
  title: string | null;
  type: string;
  status: string;
  scheduled_for: string | null;
  publish_error: string | null;
  created_by: string | null;
  body: string | null;
  source: string | null;
  news_item_id: string | null;
  created_at: string;
  updated_at: string;
  campaigns: { name: string } | null;
  social_accounts: { display_name: string | null; platform: string | null; team_member_id?: string | null } | null;
  content_images: Array<Pick<ImageRow, 'is_selected' | 'review_outcome'> & { thread_segment_id: string | null }> | null;
};

/** The same rule `splitDraftImages` applies: a selected, live, post-level image. */
function hasSelectedImage(rows: CardRow['content_images']): boolean {
  return (rows ?? []).some(
    (r) => r.thread_segment_id === null && r.is_selected !== false && isLive(r),
  );
}

function toCard(row: CardRow): ContentCard {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    type: row.type,
    status: row.status as ContentStatus,
    scheduledFor: row.scheduled_for,
    publishError: row.publish_error,
    createdBy: row.created_by,
    campaignName: row.campaigns?.name ?? null,
    accountName: row.social_accounts?.display_name ?? null,
    platform: row.social_accounts?.platform ?? null,
    ownerTeamMemberId: row.social_accounts?.team_member_id ?? null,
    newsItemId: row.news_item_id,
    source: row.source,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    excerpt: contentExcerpt(row.body),
    hasImage: hasSelectedImage(row.content_images),
  };
}

export function createContentRepository(adapter: SupabaseAdapterContext): ContentRepository {
  const { client, principal } = adapter;

  return {
    async listCards(_ctx: ReadContext, opts?: ContentListOptions): Promise<Paginated<ContentCard>> {
      const limit = opts?.limit ?? CARD_LIMIT;
      const offset = opts?.offset ?? 0;

      let query = client.from('content_items').select(CARD_COLUMNS, { count: 'exact' });
      if (opts?.statuses && opts.statuses.length > 0) query = query.in('status', opts.statuses);

      const { data, count, error } = await query
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) throw error;

      const items = ((data ?? []) as unknown as CardRow[]).map(toCard);
      const total = count ?? items.length;

      return { items, total, hasMore: offset + items.length < total };
    },

    async countByStatus(): Promise<ContentStatusCounts> {
      const { data, error } = await client.rpc('content_status_counts');
      if (error) throw error;

      const counts: ContentStatusCounts = {};
      for (const row of data ?? []) counts[row.status as ContentStatus] = Number(row.count);
      return counts;
    },

    async getDetail(_ctx: ReadContext, idOrSlug: string): Promise<ContentDetail | null> {
      const { data: item, error } = await client
        .from('content_items')
        .select(DETAIL_COLUMNS)
        // A card links by slug, an email links by id. Which column that is, is
        // a fact about the data, so the page no longer has to work it out.
        .eq(isUuid(idOrSlug) ? 'id' : 'slug', idOrSlug)
        .maybeSingle();

      if (error) throw error;
      if (!item) return null;

      // Three reads that each depend on what the item turned out to be, and on
      // nothing else — so they go together rather than in sequence.
      const [segments, feedback, spec, image, imageRequest, siblings] = await Promise.all([
        item.is_thread ? readThreadSegments(client, item.id) : Promise.resolve([]),
        item.social_account_id ? readDraftFeedback(client, item.id) : Promise.resolve([]),
        client.from('platform_specs').select('max_chars').eq('platform', item.type).maybeSingle(),
        readDraftImages(client, item.id),
        readLatestImageRequest(client, item.id),
        readSiblings(client, item),
      ]);

      const embeds = item as unknown as {
        social_accounts: (CardRow['social_accounts'] & OwnerEmbed) | null;
        approver: { full_name: string | null } | null;
        approved_by: string | null;
        approved_at: string | null;
      };
      const account = embeds.social_accounts;

      return {
        id: item.id,
        slug: item.slug,
        title: item.title,
        type: item.type,
        status: item.status as ContentStatus,
        body: item.body,
        isThread: item.is_thread ?? false,
        socialAccountId: item.social_account_id,
        scheduledFor: item.scheduled_for,
        publishedAt: item.published_at,
        publishError: item.publish_error,
        createdAt: item.created_at,
        updatedAt: item.updated_at,
        threadSegments: segments,
        priorFeedback: feedback,
        maxChars: spec.data?.max_chars ?? null,
        image: image.image,
        imageCandidates: image.candidates,
        latestImageRequest: imageRequest,
        source: item.source,
        accountName: account?.display_name ?? null,
        platform: account?.platform ?? null,
        ...toOwnership(account),
        approvedBy: embeds.approved_by ?? null,
        approvedByName: embeds.approved_by ? (embeds.approver?.full_name ?? null) : null,
        approvedAt: embeds.approved_at ?? null,
        complianceStatus: item.compliance_status,
        complianceRationale: item.compliance_rationale,
        newsItemId: item.news_item_id,
        siblings,
      };
    },

    async getSocialDraftCopy(
      _ctx: ReadContext,
      id: string,
    ): Promise<SocialDraftCopy | null> {
      const { data: item, error } = await client
        .from('content_items')
        .select('id, title, body, type, is_thread, social_account_id, disclaimer_snippet_id')
        .eq('id', id)
        // This surface only exists for the two social platforms; anything else
        // reads as not found rather than rendering an empty copy box.
        .in('type', ['linkedin', 'twitter_x'])
        .maybeSingle();

      if (error) throw error;
      if (!item) return null;

      const [account, segments, disclaimer, image] = await Promise.all([
        item.social_account_id
          ? client
              .from('social_accounts')
              .select('display_name')
              .eq('id', item.social_account_id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        item.is_thread
          ? client
              .from('thread_segments')
              .select('body')
              .eq('content_item_id', item.id)
              .order('sequence', { ascending: true })
          : Promise.resolve({ data: null }),
        item.disclaimer_snippet_id
          ? client
              .from('compliance_snippets')
              .select('body')
              .eq('id', item.disclaimer_snippet_id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        readDraftImages(client, item.id),
      ]);

      return {
        title: item.title,
        platform: item.type as 'linkedin' | 'twitter_x',
        accountName: account.data?.display_name ?? null,
        body: item.body,
        isThread: item.is_thread ?? false,
        segments: (segments.data ?? []).map((segment) => segment.body),
        disclaimerText: disclaimer.data?.body ?? null,
        image: image.image
          ? { storagePath: image.image.storagePath, altText: image.image.altText, headline: image.image.headline }
          : null,
      };
    },

    async getPublishGate(_ctx: ReadContext, id: string): Promise<PublishGate | null> {
      const { data: item, error } = await client
        .from('content_items')
        .select(GATE_COLUMNS)
        .eq('id', id)
        .maybeSingle();

      if (error) throw error;
      if (!item) return null;

      // Both lookups depend on the item, and neither depends on the other. The
      // credential is per-account, so there is nothing to ask for when the post
      // is not linked to one yet.
      const [credential, spec] = await Promise.all([
        item.social_account_id
          ? client
              .from('social_credentials')
              .select('expires_at')
              .eq('social_account_id', item.social_account_id)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        client.from('platform_specs').select('max_chars').eq('platform', item.type).maybeSingle(),
      ]);

      return {
        status: item.status as ContentStatus,
        type: item.type,
        body: item.body,
        isThread: item.is_thread ?? false,
        approvedBy: item.approved_by,
        complianceStatus: item.compliance_status,
        socialAccountId: item.social_account_id,
        credentialExpiresAt: credential.data?.expires_at ?? null,
        maxChars: spec.data?.max_chars ?? null,
        ...toOwnership((item as unknown as { social_accounts: OwnerEmbed }).social_accounts),
      };
    },

    async getEditGuard(_ctx: ReadContext, id: string): Promise<ContentEditGuard | null> {
      const { data, error } = await client
        .from('content_items')
        .select(EDIT_GUARD_COLUMNS)
        .eq('id', id)
        .maybeSingle();

      if (error) throw error;
      if (!data) return null;

      return {
        status: data.status as ContentStatus,
        isThread: data.is_thread ?? false,
        isPublishLocked: data.publish_locked_at !== null,
        ...toOwnership((data as unknown as { social_accounts: OwnerEmbed }).social_accounts),
      };
    },

    async createItem(input: NewContentItem): Promise<void> {
      const { error } = await client.from('content_items').insert({
        title: input.title,
        type: input.type,
        body: input.body,
        status: input.status,
        scheduled_for: input.scheduledFor,
        published_at: null,
        author_id: input.authorId,
        knowledge_item_ids: null,
        iteration_count: 0,
      });

      if (error) throw error;
    },

    async updateBody(id: string, input: { title?: string; body: string }): Promise<void> {
      // Re-read the link fields rather than take them from the caller: whether
      // a cleared compliance verdict survives an edit is an invariant, and a
      // caller that forgot to pass a flag would silently break it.
      const { data: existing, error: readError } = await client
        .from('content_items')
        .select('campaign_id, social_account_id')
        .eq('id', id)
        .maybeSingle();

      if (readError) throw readError;

      const update: Record<string, unknown> = {
        body: input.body || null,
        char_count: input.body.length,
      };
      if (input.title !== undefined) update.title = input.title || null;
      if (existing?.campaign_id || existing?.social_account_id) {
        update.compliance_status = 'pending';
        update.compliance_checked_at = null;
      }

      const { error } = await client.from('content_items').update(update).eq('id', id);
      if (error) throw error;
    },

    async setStatus(id: string, status: ContentStatus): Promise<void> {
      const { error } = await client.from('content_items').update({ status }).eq('id', id);
      if (error) throw error;
    },

    async addDraftFeedback(
      contentItemId: string,
      input: { feedback: string; verdict?: 'positive' | 'negative' },
    ): Promise<boolean> {
      const { data: item, error: readError } = await client
        .from('content_items')
        .select('id, type, body, is_thread, social_account_id, post_form')
        .eq('id', contentItemId)
        .maybeSingle();

      if (readError) throw readError;
      if (!item?.social_account_id) return false;

      // Snapshot the draft as it reads now. A thread's text lives on its
      // segments, so they are joined before the excerpt is cut.
      let draftText = item.body ?? '';
      if (item.is_thread) {
        const segments = await readThreadSegments(client, item.id);
        const joined = segments.map((segment) => segment.body).join(' ');
        if (joined) draftText = joined;
      }

      const { error } = await client.from('content_feedback').insert({
        content_item_id: item.id,
        social_account_id: item.social_account_id,
        // Denormalised so the agents-side distiller needs no joins — the
        // insert itself wakes it through Realtime.
        platform: item.type,
        post_form: item.post_form ?? null,
        verdict: input.verdict ?? null,
        feedback: input.feedback.trim(),
        draft_excerpt: draftText ? draftText.slice(0, EXCERPT_MAX) : null,
        created_by: principal.userId,
      });

      if (error) throw error;
      return true;
    },

    async schedule(id: string, when: Date): Promise<void> {
      const { error } = await client
        .from('content_items')
        .update({
          status: 'scheduled',
          scheduled_for: when.toISOString(),
          // Scheduling is the sign-off. Whoever schedules is the approver, read
          // from the bound principal rather than taken from the caller.
          approved_by: principal.userId,
          approved_at: new Date().toISOString(),
          // A re-schedule has to clear the previous failure, or the card keeps
          // showing an error for an attempt that is no longer pending.
          publish_error: null,
          publish_attempts: 0,
          publish_locked_at: null,
        })
        .eq('id', id);

      if (error) throw error;
    },

    async unschedule(id: string): Promise<void> {
      // Compliance stays as it is: an edit resets it through updateBody.
      const { error } = await client
        .from('content_items')
        .update({
          status: 'draft',
          scheduled_for: null,
          approved_by: null,
          approved_at: null,
        })
        .eq('id', id);

      if (error) throw error;
    },

    async markPosted(id: string): Promise<void> {
      const now = new Date().toISOString();
      const { error } = await client
        .from('content_items')
        .update({
          status: 'published',
          approved_by: principal.userId,
          approved_at: now,
          published_at: now,
        })
        .eq('id', id);

      if (error) throw error;
    },
  };
}
