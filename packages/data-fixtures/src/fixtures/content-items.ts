import type { ContentCard, ContentDetail, ContentImage, PublishGate } from '@platform/data';
import { contentExcerpt } from '@platform/data';
import { at } from './anchor';

/**
 * The content pipeline.
 *
 * Staged around the publish gate: a draft on one side, a published item on the
 * other, and — the row that carries the most weight — one held by a compliance
 * verdict with a stated reason. Compliance being a gate with a reason rather
 * than a checkbox is, for a business that states facts and never conclusions,
 * the whole point.
 *
 * ## Where the flagged verdict shows
 *
 * `ContentCard` carries `status` but not `complianceStatus`; the verdict lives
 * on `PublishGate`, which is read when someone tries to publish. So the flagged
 * item appears in the list as a `draft` and reveals *why* it is stuck when the
 * gate is asked. That is the app's real shape rather than a fixture
 * convenience — the list is a board, the gate is the decision — but it does
 * mean the staging table's "Lex flagged" row is only half visible on the list
 * screen. See the Phase 6 notes in `build-progress.md`.
 *
 * ## Prose rules
 *
 * Drafts are written to brand voice: plain, no exclamation marks, sentence
 * case, capital-B Bitcoin for the network and lowercase for the unit, none of
 * the banned terminology. The flagged draft is deliberately written to *fail* —
 * it is the one piece of prose here that is supposed to read as a view rather
 * than an observation, because that is what makes the verdict legible.
 */

/** Card fields a fixture states. Timestamps, the excerpt and the image flag are derived. */
type FixtureCard = Omit<ContentCard, 'createdAt' | 'updatedAt' | 'excerpt' | 'hasImage'>;

/** Detail fields a fixture states. Everything shared with the card or the gate is derived. */
type FixtureDetail = Omit<
  ContentDetail,
  | 'id'
  | 'slug'
  | 'title'
  | 'type'
  | 'status'
  | 'source'
  | 'accountName'
  | 'platform'
  | 'newsItemId'
  | 'complianceStatus'
  | 'ownerTeamMemberId'
  | 'ownerName'
  | 'approvedBy'
  | 'approvedByName'
  | 'approvedAt'
  | 'siblings'
  | 'image'
  | 'imageCandidates'
  | 'latestImageRequest'
>;

interface ContentFixture {
  card: FixtureCard;
  detail: FixtureDetail;
  gate: Omit<PublishGate, 'status' | 'type' | 'body' | 'isThread' | 'ownerTeamMemberId' | 'ownerName'>;
}

function fixtures(anchor: Date): ContentFixture[] {
  return [
    {
      // ── Before the gate.
      card: {
        id: 'cnt-custody-draft',
        slug: 'custody-post-mortem-draft',
        title: 'What a good custody post-mortem looks like',
        type: 'linkedin',
        status: 'draft',
        scheduledFor: null,
        publishError: null,
        createdBy: 'charlie',
        campaignName: null,
        accountName: null,
        platform: 'linkedin',
        // Every fixture account is the company's or none, so every item is shared.
        ownerTeamMemberId: null,
        // Shared with the X variant below: one story, two drafts.
        newsItemId: 'news-custody-incident',
        source: 'charlie',
      },
      detail: {
        complianceRationale: null,
        body: [
          'A custody provider published a post-mortem this week describing a signing key that',
          'sat briefly on a machine outside its documented boundary during a scheduled rotation.',
          'No loss, no unauthorised signature, and a clear account of how they found it.',
          '',
          'The disclosure is the interesting part. A provider that publishes the near-miss is',
          'telling you what their internal process actually catches. One that publishes nothing',
          'is telling you nothing at all, which is not the same as telling you it went well.',
          '',
          'Worth asking your own provider what their last one was.',
        ].join('\n'),
        isThread: false,
        socialAccountId: null,
        scheduledFor: null,
        publishedAt: null,
        publishError: null,
        createdAt: at(anchor, -1),
        updatedAt: at(anchor, -1),
        threadSegments: [],
        priorFeedback: [],
        maxChars: 3000,
      },
      gate: {
        approvedBy: null,
        complianceStatus: 'pending',
        socialAccountId: null,
        credentialExpiresAt: null,
        maxChars: 3000,
      },
    },
    {
      // ── The custody story's second draft. Charlie writes LinkedIn and X from
      // one story, so the inbox shows these two as one row with two variants.
      card: {
        id: 'cnt-custody-draft-x',
        slug: 'custody-post-mortem-draft-x',
        title: 'What a good custody post-mortem looks like',
        type: 'twitter_x',
        status: 'draft',
        scheduledFor: null,
        publishError: null,
        createdBy: 'charlie',
        campaignName: null,
        accountName: null,
        platform: 'twitter_x',
        // Every fixture account is the company's or none, so every item is shared.
        ownerTeamMemberId: null,
        newsItemId: 'news-custody-incident',
        source: 'charlie',
      },
      detail: {
        complianceRationale: null,
        body: [
          'A custody provider published a post-mortem on a signing key that briefly sat outside',
          'its documented boundary. No loss. The disclosure says more about their process than',
          'a quiet year would.',
        ].join(' '),
        isThread: false,
        socialAccountId: null,
        scheduledFor: null,
        publishedAt: null,
        publishError: null,
        createdAt: at(anchor, -1),
        updatedAt: at(anchor, -1),
        threadSegments: [],
        priorFeedback: [],
        maxChars: 280,
      },
      gate: {
        approvedBy: null,
        complianceStatus: 'pending',
        socialAccountId: null,
        credentialExpiresAt: null,
        maxChars: 280,
      },
    },
    {
      // ── The row that carries the surface. Written to fail, so the verdict
      // has something real to point at.
      card: {
        id: 'cnt-flagged',
        slug: 'treasury-cash-drag-flagged',
        title: 'Holding cash through a disinflation',
        type: 'linkedin',
        status: 'draft',
        scheduledFor: null,
        publishError: null,
        createdBy: 'charlie',
        campaignName: null,
        accountName: 'BTS',
        platform: 'linkedin',
        ownerTeamMemberId: null,
        newsItemId: null,
        source: 'charlie',
      },
      detail: {
        complianceRationale:
          'Tells the reader what to do with operating cash and when. That is a recommendation, not an observation.',
        body: [
          'Trimmed-mean inflation eased for a third consecutive quarter. If your company is',
          'sitting on operating cash well beyond what the next twelve months need, now is the',
          'moment to move some of it into a harder reserve asset before the window closes.',
          '',
          'Companies that wait for certainty will be doing this at a worse entry point.',
        ].join('\n'),
        isThread: false,
        socialAccountId: 'acc-linkedin',
        scheduledFor: null,
        publishedAt: null,
        publishError: null,
        createdAt: at(anchor, -2),
        updatedAt: at(anchor, -2),
        threadSegments: [],
        priorFeedback: [
          {
            id: 'fb-flagged',
            verdict: 'negative',
            feedback:
              'This tells a reader what to do with their balance sheet and when. We are not licensed to do that, and "before the window closes" is a timing call on top of it. Rewrite as what the data did.',
            createdAt: at(anchor, -2),
          },
        ],
        maxChars: 3000,
      },
      gate: {
        approvedBy: null,
        // The verdict, with a reason attached in the feedback above. Not a
        // checkbox: something read this and said what was wrong with it.
        complianceStatus: 'flagged',
        socialAccountId: 'acc-linkedin',
        credentialExpiresAt: at(anchor, 40),
        maxChars: 3000,
      },
    },
    {
      // ── After the gate.
      card: {
        id: 'cnt-published',
        slug: 'what-a-quiet-day-looks-like',
        title: 'Most days, nothing happens',
        type: 'linkedin',
        status: 'published',
        scheduledFor: null,
        publishError: null,
        createdBy: 'charlie',
        campaignName: null,
        accountName: 'BTS',
        platform: 'linkedin',
        ownerTeamMemberId: null,
        newsItemId: null,
        source: 'charlie',
      },
      detail: {
        complianceRationale: null,
        body: [
          'Our daily market report ran this morning, computed its findings, scored them, and',
          'told us nothing material happened. That is the correct output for most days.',
          '',
          'A system that produces an insight every morning is not observing the market. It is',
          'producing insights, which is a different job and a much easier one.',
        ].join('\n'),
        isThread: false,
        socialAccountId: 'acc-linkedin',
        scheduledFor: null,
        publishedAt: at(anchor, -4),
        publishError: null,
        createdAt: at(anchor, -6),
        updatedAt: at(anchor, -4),
        threadSegments: [],
        priorFeedback: [],
        maxChars: 3000,
      },
      gate: {
        approvedBy: 'director',
        complianceStatus: 'cleared',
        socialAccountId: 'acc-linkedin',
        credentialExpiresAt: at(anchor, 40),
        maxChars: 3000,
      },
    },
    {
      // ── An idea, so the board's left-hand column is not empty and the
      // pipeline reads as a pipeline rather than a two-state toggle.
      card: {
        id: 'cnt-idea',
        slug: 'reconciliation-cycles-idea',
        title: 'Reconciliation cycles, and why the consultation matters',
        type: 'idea',
        status: 'idea',
        scheduledFor: null,
        publishError: null,
        createdBy: 'director',
        campaignName: null,
        accountName: null,
        platform: null,
        ownerTeamMemberId: null,
        newsItemId: null,
        source: 'manual',
      },
      detail: {
        complianceRationale: null,
        body: null,
        isThread: false,
        socialAccountId: null,
        scheduledFor: null,
        publishedAt: null,
        publishError: null,
        createdAt: at(anchor, -1),
        updatedAt: at(anchor, -1),
        threadSegments: [],
        priorFeedback: [],
        maxChars: null,
      },
      gate: {
        approvedBy: null,
        complianceStatus: null,
        socialAccountId: null,
        credentialExpiresAt: null,
        maxChars: null,
      },
    },
  ];
}

export function contentCards(anchor: Date): ContentCard[] {
  const images = contentImageRows(anchor);
  return fixtures(anchor).map(({ card, detail }) => ({
    ...card,
    createdAt: detail.createdAt,
    updatedAt: detail.updatedAt,
    excerpt: contentExcerpt(detail.body),
    // The same rule the detail's image uses, so the list and the page agree.
    hasImage: selectDraftImages(images[card.id] ?? []).image !== null,
  }));
}

export function contentDetails(anchor: Date): ContentDetail[] {
  const all = fixtures(anchor);
  return all.map(({ card, detail, gate }) => ({
    id: card.id,
    slug: card.slug,
    title: card.title,
    type: card.type,
    status: card.status,
    source: card.source,
    accountName: card.accountName,
    platform: card.platform,
    newsItemId: card.newsItemId,
    complianceStatus: gate.complianceStatus,
    ownerTeamMemberId: card.ownerTeamMemberId,
    ownerName: null,
    approvedBy: gate.approvedBy,
    approvedByName: null,
    approvedAt: null,
    ...detail,
    siblings: card.newsItemId
      ? all
          .filter((other) => other.card.newsItemId === card.newsItemId && other.card.id !== card.id)
          .map((other) => ({
            id: other.card.id,
            slug: other.card.slug,
            type: other.card.type,
            accountName: other.card.accountName,
            platform: other.card.platform,
          }))
      : [],
    ...selectDraftImages(contentImageRows(anchor)[card.id] ?? []),
    latestImageRequest: null,
  }));
}

/** A stored image row: the read model plus the outcome the selection rule reads. */
export interface FixtureImageRow extends ContentImage {
  reviewOutcome: 'kept' | 'regenerated' | 'removed' | 'not_chosen' | null;
}

function imageRow(anchor: Date, overrides: Partial<FixtureImageRow> & Pick<FixtureImageRow, 'id' | 'generationGroupId'>): FixtureImageRow {
  const group = overrides.generationGroupId;
  return {
    source: 'ai_generated',
    storagePath: `social-images/demo/${group}/linkedin-1200x627.png`,
    masterPath: `social-images/demo/${group}/master-16x9.png`,
    artAspect: '16:9',
    cardType: 'image_only',
    headline: null,
    kicker: null,
    headlineVerdict: null,
    altText: 'A pencil sketch of a pier whose far end is only outlined.',
    platformCrop: 'linkedin_1200x627',
    brief: null,
    tension: null,
    layout: null,
    motifKey: null,
    reviewNote: null,
    assembledPrompt: null,
    brandVisualVersion: '1.1',
    modelId: 'google/gemini-2.5-flash-image',
    costUsd: 0.04,
    isStyleAnchor: false,
    altTextVerdict: { classification: 'educational', rationale: 'Describes the picture.', checkedAt: at(anchor, -2) },
    candidateSetId: 'set-flagged',
    candidateIndex: 0,
    isSelected: false,
    createdAt: at(anchor, -2),
    reviewOutcome: null,
    ...overrides,
  };
}

/**
 * Image rows per draft, newest first, as the table holds them. One draft
 * carries a run's candidate set (the selected one, an unselected one written
 * after it, so "newest" is not "selected") and a removed image from an earlier
 * run, so the selection rule has something to get wrong. The demo never renders
 * these: they exist for the content-images contract both adapters pass.
 */
export function contentImageRows(anchor: Date): Record<string, FixtureImageRow[]> {
  const concept = (symbol: string, twist: string, layout: string, tension: string) => ({
    tension,
    symbol,
    twist,
    subject: `${symbol}: ${twist.toLowerCase()}`,
    layout,
    alt_text: `A linocut of ${symbol.toLowerCase()}.`,
  });
  const bridge = concept('A lighthouse', 'One solid gold beam cuts through the fog', 'against_gold', 'After years of fog, clarity is coming.');
  const pier = concept('A rubber stamp', 'Giant, its fresh print in gold on a blank sheet', 'hero_left', 'The rules are about to land.');
  return {
    'cnt-flagged': [
      imageRow(anchor, { id: 'img-flagged-bridge', generationGroupId: 'grp-bridge', candidateIndex: 1, brief: bridge, tension: bridge.tension, layout: bridge.layout }),
      imageRow(anchor, { id: 'img-flagged-pier', generationGroupId: 'grp-pier', candidateIndex: 0, isSelected: true, brief: pier, tension: pier.tension, layout: pier.layout }),
      imageRow(anchor, {
        id: 'img-flagged-removed',
        generationGroupId: 'grp-removed',
        candidateSetId: 'set-earlier',
        isSelected: true,
        reviewOutcome: 'removed',
        createdAt: at(anchor, -3),
      }),
    ],
  };
}

/** The selection rule, as the live adapter applies it: the selected live image, and its set's other live candidates. */
export function selectDraftImages(rows: FixtureImageRow[]): Pick<ContentDetail, 'image' | 'imageCandidates'> {
  const strip = ({ reviewOutcome: _outcome, ...image }: FixtureImageRow): ContentImage => image;
  const live = rows.filter((r) => r.reviewOutcome !== 'removed' && r.reviewOutcome !== 'regenerated');
  const selected = live.find((r) => r.isSelected) ?? null;
  const setId = selected?.candidateSetId ?? live[0]?.candidateSetId ?? null;
  const candidates = setId
    ? live
        .filter((r) => r.candidateSetId === setId && r.id !== selected?.id && !r.isSelected)
        .sort((x, y) => (x.candidateIndex ?? 0) - (y.candidateIndex ?? 0))
    : [];
  return { image: selected ? strip(selected) : null, imageCandidates: candidates.map(strip) };
}

export function publishGates(anchor: Date): Record<string, PublishGate> {
  return Object.fromEntries(
    fixtures(anchor).map(({ card, detail, gate }) => [
      card.id,
      {
        status: card.status,
        type: card.type,
        body: detail.body,
        isThread: detail.isThread,
        ownerTeamMemberId: card.ownerTeamMemberId,
        ownerName: null,
        ...gate,
      },
    ]),
  );
}
