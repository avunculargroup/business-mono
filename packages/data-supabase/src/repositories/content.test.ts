import { beforeEach, describe, expect, it } from 'vitest';
import { describeContentImagesContract, expectPaginationContract, testReadContext } from '@platform/data/testing';
import type { Principal } from '@platform/data';
import { createFakeSupabase, type FakeSupabaseClient } from '../../test/mocks/supabase';
import { createSupabaseRepositories } from '../bundle';
import type { PlatformSupabaseClient } from '../adapterContext';

const principal: Principal = { kind: 'team', userId: 'director-1' };
const ctx = testReadContext();

let client: FakeSupabaseClient;

function content() {
  return createSupabaseRepositories(client as unknown as PlatformSupabaseClient, principal)
    .content;
}

function cardRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'c1',
    slug: 'why-treasuries-hold-bitcoin',
    title: 'Why treasuries hold Bitcoin',
    type: 'linkedin',
    status: 'draft',
    scheduled_for: null,
    publish_error: null,
    created_by: null,
    body: null,
    source: 'charlie',
    news_item_id: null,
    created_at: '2026-11-30T19:40:00Z',
    updated_at: '2026-11-30T19:40:00Z',
    campaigns: null,
    social_accounts: null,
    content_images: [],
    ...overrides,
  };
}

beforeEach(() => {
  client = createFakeSupabase();
});

describe('listCards', () => {
  it('satisfies the pagination contract', async () => {
    client.__setRows('content_items', [
      cardRow({ id: 'c' }),
      cardRow({ id: 'b' }),
      cardRow({ id: 'a' }),
    ]);

    await expectPaginationContract((readCtx, opts) => content().listCards(readCtx, opts), {
      total: 3,
      ctx,
    });
  });

  it('flattens the embedded campaign and account names', async () => {
    client.__setRows('content_items', [
      cardRow({
        campaigns: { name: 'Q3 treasury series' },
        social_accounts: { display_name: 'BTS on LinkedIn', platform: 'linkedin' },
      }),
    ]);

    const [card] = (await content().listCards(ctx)).items;

    expect(card).toMatchObject({
      campaignName: 'Q3 treasury series',
      accountName: 'BTS on LinkedIn',
      platform: 'linkedin',
    });
  });

  it('leaves the names null for an unlinked draft', async () => {
    client.__setRows('content_items', [cardRow()]);

    const [card] = (await content().listCards(ctx)).items;

    expect(card).toMatchObject({ campaignName: null, accountName: null, platform: null });
  });

  it('narrows to the asked-for statuses in the query', async () => {
    client.__setRows('content_items', [cardRow()]);

    await content().listCards(ctx, { statuses: ['idea', 'draft'] });

    expect(client.__buildersFor('content_items')[0].in).toHaveBeenCalledWith('status', ['idea', 'draft']);
  });

  it('asks for every status when none is given', async () => {
    client.__setRows('content_items', [cardRow()]);

    await content().listCards(ctx);
    await content().listCards(ctx, { statuses: [] });

    for (const builder of client.__buildersFor('content_items')) {
      expect(builder.in).not.toHaveBeenCalled();
    }
  });

  it('maps the story link, source and timestamps', async () => {
    client.__setRows('content_items', [cardRow({ news_item_id: 'story-1' })]);

    const [card] = (await content().listCards(ctx)).items;

    expect(card).toMatchObject({
      newsItemId: 'story-1',
      source: 'charlie',
      createdAt: '2026-11-30T19:40:00Z',
      updatedAt: '2026-11-30T19:40:00Z',
    });
  });

  it('cuts the excerpt from the body and does not hand the body on', async () => {
    client.__setRows('content_items', [
      cardRow({ body: 'Bhutan mined bitcoin with excess hydropower.\n\nThe second paragraph.' }),
    ]);

    const [card] = (await content().listCards(ctx)).items;

    expect(card.excerpt).toBe('Bhutan mined bitcoin with excess hydropower.');
    expect(card).not.toHaveProperty('body');
  });

  it('has an image only when a selected, live, post-level image exists', async () => {
    client.__setRows('content_items', [
      cardRow({ id: 'selected', content_images: [{ is_selected: true, review_outcome: null, thread_segment_id: null }] }),
      cardRow({ id: 'none', content_images: [] }),
      cardRow({ id: 'unselected', content_images: [{ is_selected: false, review_outcome: null, thread_segment_id: null }] }),
      cardRow({ id: 'removed', content_images: [{ is_selected: true, review_outcome: 'removed', thread_segment_id: null }] }),
      cardRow({ id: 'segment', content_images: [{ is_selected: true, review_outcome: null, thread_segment_id: 'seg-1' }] }),
    ]);

    const cards = (await content().listCards(ctx)).items;

    expect(Object.fromEntries(cards.map((c) => [c.id, c.hasImage]))).toEqual({
      selected: true,
      none: false,
      unselected: false,
      removed: false,
      segment: false,
    });
    // Embedded in the list read: no per-row image query.
    expect(client.__buildersFor('content_images')).toHaveLength(0);
  });

  it('orders newest first, in the query', async () => {
    client.__setRows('content_items', [cardRow()]);

    await content().listCards(ctx);

    expect(client.__buildersFor('content_items')[0].order).toHaveBeenCalledWith('created_at', {
      ascending: false,
    });
  });
});

describe('countByStatus', () => {
  it('reads the grouped counts in one call and keys them by status', async () => {
    client.rpc.mockResolvedValueOnce({
      data: [
        { status: 'draft', count: 574 },
        { status: 'review', count: '1' },
      ],
      error: null,
    });

    expect(await content().countByStatus(ctx)).toEqual({ draft: 574, review: 1 });
    expect(client.rpc).toHaveBeenCalledTimes(1);
    expect(client.rpc).toHaveBeenCalledWith('content_status_counts');
  });

  it('fails loudly rather than reporting empty stages', async () => {
    client.rpc.mockResolvedValueOnce({ data: null, error: { message: 'denied' } });

    await expect(content().countByStatus(ctx)).rejects.toMatchObject({ message: 'denied' });
  });
});

describe('getPublishGate', () => {
  function gateRow(overrides: Record<string, unknown> = {}) {
    return {
      status: 'approved',
      type: 'linkedin',
      body: 'A post body.',
      approved_by: 'director-1',
      compliance_status: 'cleared',
      is_thread: false,
      social_account_id: 'acct-1',
      ...overrides,
    };
  }

  it('gathers the item, its credential and the platform limit into one answer', async () => {
    client.__setResponse('content_items', { data: gateRow(), error: null });
    client.__setResponse('social_credentials', {
      data: { expires_at: '2027-01-01T00:00:00Z' },
      error: null,
    });
    client.__setResponse('platform_specs', { data: { max_chars: 3000 }, error: null });

    expect(await content().getPublishGate(ctx, 'c1')).toEqual({
      status: 'approved',
      type: 'linkedin',
      body: 'A post body.',
      isThread: false,
      approvedBy: 'director-1',
      complianceStatus: 'cleared',
      socialAccountId: 'acct-1',
      credentialExpiresAt: '2027-01-01T00:00:00Z',
      maxChars: 3000,
      ownerTeamMemberId: null,
      ownerName: null,
    });
  });

  it('reads the owner through the account, never from a display name', async () => {
    client.__setResponse('content_items', {
      data: gateRow({ social_accounts: { team_member_id: 'tm-2', owner: { full_name: 'Sam Lee' } } }),
      error: null,
    });

    expect(await content().getPublishGate(ctx, 'c1')).toMatchObject({
      ownerTeamMemberId: 'tm-2',
      ownerName: 'Sam Lee',
    });
  });

  it('treats an account with no owner (the company account) as shared', async () => {
    client.__setResponse('content_items', {
      data: gateRow({ social_accounts: { team_member_id: null, owner: null } }),
      error: null,
    });

    expect(await content().getPublishGate(ctx, 'c1')).toMatchObject({
      ownerTeamMemberId: null,
      ownerName: null,
    });
  });

  it('looks the spec up by the item type, not by a hardcoded platform', async () => {
    // The action only schedules LinkedIn today, but a gate that always asked
    // for LinkedIn's limit would silently pass the wrong one the day it does not.
    client.__setResponse('content_items', { data: gateRow({ type: 'twitter_x' }), error: null });

    await content().getPublishGate(ctx, 'c1');

    expect(client.__buildersFor('platform_specs')[0].eq).toHaveBeenCalledWith(
      'platform',
      'twitter_x',
    );
  });

  it('does not ask for a credential when the post has no account', async () => {
    client.__setResponse('content_items', {
      data: gateRow({ social_account_id: null }),
      error: null,
    });

    const gate = await content().getPublishGate(ctx, 'c1');

    expect(gate?.credentialExpiresAt).toBeNull();
    expect(client.__buildersFor('social_credentials')).toHaveLength(0);
  });

  it('reports a missing credential as null rather than failing', async () => {
    // "Not connected" and "connected but expired" are different messages to a
    // director, so the gate has to be able to tell them apart.
    client.__setResponse('content_items', { data: gateRow(), error: null });
    client.__setResponse('social_credentials', { data: null, error: null });

    const gate = await content().getPublishGate(ctx, 'c1');

    expect(gate?.credentialExpiresAt).toBeNull();
  });

  it('is null for an item that is gone, so the caller can word it', async () => {
    client.__setResponse('content_items', { data: null, error: null });

    expect(await content().getPublishGate(ctx, 'nope')).toBeNull();
  });
});

describe('getEditGuard', () => {
  it('reports the publish lock as a boolean, not a timestamp', async () => {
    client.__setResponse('content_items', {
      data: {
        status: 'draft',
        is_thread: false,
        campaign_id: null,
        social_account_id: null,
        publish_locked_at: '2026-08-19T00:00:00Z',
      },
      error: null,
    });

    expect(await content().getEditGuard(ctx, 'c1')).toEqual({
      status: 'draft',
      isThread: false,
      isPublishLocked: true,
      ownerTeamMemberId: null,
      ownerName: null,
    });
  });

  it('carries the account owner', async () => {
    client.__setResponse('content_items', {
      data: {
        status: 'draft',
        is_thread: false,
        campaign_id: null,
        social_account_id: 'acc-1',
        publish_locked_at: null,
        social_accounts: { team_member_id: 'tm-2', owner: { full_name: 'Sam Lee' } },
      },
      error: null,
    });

    expect(await content().getEditGuard(ctx, 'c1')).toMatchObject({
      ownerTeamMemberId: 'tm-2',
      ownerName: 'Sam Lee',
    });
  });

  it('is not locked when the poller does not hold the row', async () => {
    client.__setResponse('content_items', {
      data: {
        status: 'draft',
        is_thread: true,
        campaign_id: null,
        social_account_id: null,
        publish_locked_at: null,
      },
      error: null,
    });

    expect(await content().getEditGuard(ctx, 'c1')).toMatchObject({
      isPublishLocked: false,
      isThread: true,
    });
  });

  it('is null for an item that is gone', async () => {
    client.__setResponse('content_items', { data: null, error: null });

    expect(await content().getEditGuard(ctx, 'nope')).toBeNull();
  });
});

describe('updateBody', () => {
  it('stores the body and its character count', async () => {
    client.__queueResponses('content_items', [
      { data: { campaign_id: null, social_account_id: null }, error: null },
      { data: null, error: null },
    ]);

    await content().updateBody('c1', { body: 'Twelve chars' });

    expect(client.__buildersFor('content_items')[1].update).toHaveBeenCalledWith({
      body: 'Twelve chars',
      char_count: 12,
    });
  });

  it('resets compliance on an account-linked draft', async () => {
    // A cleared verdict must not survive an edit. Decided from the row, not
    // from a caller-supplied flag, so a caller cannot forget it.
    client.__queueResponses('content_items', [
      { data: { campaign_id: null, social_account_id: 'acct-1' }, error: null },
      { data: null, error: null },
    ]);

    await content().updateBody('c1', { body: 'Edited.' });

    expect(client.__buildersFor('content_items')[1].update).toHaveBeenCalledWith(
      expect.objectContaining({ compliance_status: 'pending', compliance_checked_at: null }),
    );
  });

  it('resets compliance on a campaign-linked draft too', async () => {
    client.__queueResponses('content_items', [
      { data: { campaign_id: 'camp-1', social_account_id: null }, error: null },
      { data: null, error: null },
    ]);

    await content().updateBody('c1', { body: 'Edited.' });

    expect(client.__buildersFor('content_items')[1].update).toHaveBeenCalledWith(
      expect.objectContaining({ compliance_status: 'pending' }),
    );
  });

  it('leaves compliance alone on an unlinked draft', async () => {
    client.__queueResponses('content_items', [
      { data: { campaign_id: null, social_account_id: null }, error: null },
      { data: null, error: null },
    ]);

    await content().updateBody('c1', { body: 'Edited.' });

    const [update] = client.__buildersFor('content_items')[1].update.mock.calls[0];
    expect(update).not.toHaveProperty('compliance_status');
  });

  it('only touches the title when one is given', async () => {
    client.__queueResponses('content_items', [
      { data: { campaign_id: null, social_account_id: null }, error: null },
      { data: null, error: null },
    ]);

    await content().updateBody('c1', { title: 'A title', body: 'Edited.' });

    expect(client.__buildersFor('content_items')[1].update).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'A title' }),
    );
  });

  it('stores an empty body as null rather than an empty string', async () => {
    client.__queueResponses('content_items', [
      { data: { campaign_id: null, social_account_id: null }, error: null },
      { data: null, error: null },
    ]);

    await content().updateBody('c1', { body: '' });

    expect(client.__buildersFor('content_items')[1].update).toHaveBeenCalledWith(
      expect.objectContaining({ body: null, char_count: 0 }),
    );
  });
});

describe('schedule', () => {
  it('queues the post, signs it off as the caller and clears the previous failure', async () => {
    client.__setResponse('content_items', { data: null, error: null });

    await content().schedule('c1', new Date('2026-09-01T09:00:00Z'));

    expect(client.__buildersFor('content_items')[0].update).toHaveBeenCalledWith({
      status: 'scheduled',
      scheduled_for: '2026-09-01T09:00:00.000Z',
      // Scheduling is the sign-off, stamped with the bound principal.
      approved_by: 'director-1',
      approved_at: expect.any(String),
      // A re-schedule that left publish_error set would keep showing an error
      // for an attempt that is no longer pending.
      publish_error: null,
      publish_attempts: 0,
      publish_locked_at: null,
    });
  });

  it('throws so the action can humanise it', async () => {
    client.__setResponse('content_items', { data: null, error: { message: 'nope' } });

    await expect(content().schedule('c1', new Date())).rejects.toMatchObject({
      message: 'nope',
    });
  });
});

describe('unschedule', () => {
  it('returns the post to draft and clears the time and the sign-off', async () => {
    client.__setResponse('content_items', { data: null, error: null });

    await content().unschedule('c1');

    const builder = client.__buildersFor('content_items')[0];
    // Compliance is left alone: an edit resets it through updateBody.
    expect(builder.update).toHaveBeenCalledWith({
      status: 'draft',
      scheduled_for: null,
      approved_by: null,
      approved_at: null,
    });
    expect(builder.eq).toHaveBeenCalledWith('id', 'c1');
  });
});

describe('markPosted', () => {
  it('publishes the item, signed off by the caller', async () => {
    client.__setResponse('content_items', { data: null, error: null });

    await content().markPosted('c1');

    const [update] = client.__buildersFor('content_items')[0].update.mock.calls[0] as [Record<string, string>];
    expect(update).toMatchObject({ status: 'published', approved_by: 'director-1' });
    expect(update.approved_at).toBe(update.published_at);
  });
});

function imageRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'img-1',
    source: 'ai_generated',
    storage_path: 'social-images/2026-11-08/g1/linkedin-1200x627.png',
    generation_group_id: 'g1',
    candidate_set_id: null,
    candidate_index: null,
    is_selected: true,
    alt_text: 'A sketch of a scale.',
    platform_crop: 'linkedin_1200x627',
    image_brief: { skip: false, skip_reason: null, motif_key: 'balance', subject: 's', metaphor: 'm', composition: null, alt_text: 'A sketch of a scale.' },
    assembled_prompt: 'PROMPT',
    brand_visual_version: '1.0',
    model_id: 'google/gemini-2.5-flash-image',
    cost_usd: '0.0390',
    is_style_anchor: false,
    alt_text_verdict: { classification: 'educational', needs_disclaimer: false, rationale: 'plain', checked_at: '2026-11-08T00:00:00Z' },
    review_outcome: null,
    created_at: '2026-11-08T00:00:00Z',
    ...overrides,
  };
}

describe('getDetail', () => {
  function detailRow(overrides: Record<string, unknown> = {}) {
    return {
      id: 'c1',
      title: 'Why treasuries hold Bitcoin',
      type: 'linkedin',
      status: 'draft',
      body: 'A draft body.',
      is_thread: false,
      social_account_id: null,
      scheduled_for: null,
      published_at: null,
      publish_error: null,
      created_at: '2026-08-19T00:00:00Z',
      updated_at: '2026-08-19T00:00:00Z',
      ...overrides,
    };
  }

  it('carries the compliance verdict, the account and the story', async () => {
    client.__setResponse('content_items', {
      data: detailRow({
        slug: 'bhutan',
        source: 'charlie',
        compliance_status: 'cleared',
        compliance_rationale: 'Describes what happened.',
        news_item_id: null,
        social_accounts: { display_name: 'Chris (LinkedIn)', platform: 'linkedin' },
      }),
      error: null,
    });

    expect(await content().getDetail(ctx, 'bhutan')).toMatchObject({
      slug: 'bhutan',
      source: 'charlie',
      complianceStatus: 'cleared',
      complianceRationale: 'Describes what happened.',
      accountName: 'Chris (LinkedIn)',
      platform: 'linkedin',
      newsItemId: null,
      siblings: [],
    });
  });

  it('carries the owner and who signed it off', async () => {
    client.__setResponse('content_items', {
      data: detailRow({
        news_item_id: null,
        approved_by: 'tm-2',
        approved_at: '2026-12-01T00:00:00Z',
        approver: { full_name: 'Sam Lee' },
        social_accounts: {
          display_name: 'Sam (LinkedIn)',
          platform: 'linkedin',
          team_member_id: 'tm-2',
          owner: { full_name: 'Sam Lee' },
        },
      }),
      error: null,
    });

    expect(await content().getDetail(ctx, 'c1')).toMatchObject({
      ownerTeamMemberId: 'tm-2',
      ownerName: 'Sam Lee',
      approvedBy: 'tm-2',
      approvedByName: 'Sam Lee',
      approvedAt: '2026-12-01T00:00:00Z',
    });
  });

  it('reads no siblings for a draft with no story', async () => {
    client.__setResponse('content_items', { data: detailRow({ news_item_id: null }), error: null });

    await content().getDetail(ctx, 'c1');

    // Only the item itself.
    expect(client.__buildersFor('content_items')).toHaveLength(1);
  });

  it('reads the other variants of the same story, excluding itself', async () => {
    client.__queueResponses('content_items', [
      { data: detailRow({ news_item_id: 'story-1' }), error: null },
      {
        data: [
          { id: 'c2', slug: 'bhutan-x', type: 'twitter_x', social_accounts: { display_name: 'Chris (X)', platform: 'twitter_x' } },
        ],
        error: null,
      },
    ]);

    const detail = await content().getDetail(ctx, 'c1');

    expect(detail?.siblings).toEqual([
      { id: 'c2', slug: 'bhutan-x', type: 'twitter_x', accountName: 'Chris (X)', platform: 'twitter_x' },
    ]);
    const siblingRead = client.__buildersFor('content_items')[1];
    expect(siblingRead.eq).toHaveBeenCalledWith('news_item_id', 'story-1');
    expect(siblingRead.neq).toHaveBeenCalledWith('id', 'c1');
  });

  it('matches by id when given a uuid and by slug otherwise', async () => {
    client.__setResponse('content_items', { data: detailRow(), error: null });

    await content().getDetail(ctx, '2b8f4c1a-0000-4000-8000-000000000001');
    expect(client.__buildersFor('content_items')[0].eq).toHaveBeenCalledWith(
      'id',
      '2b8f4c1a-0000-4000-8000-000000000001',
    );

    client = createFakeSupabase();
    client.__setResponse('content_items', { data: detailRow(), error: null });

    // A board card links by slug, the social-draft email links by id. Which
    // column that is, is the adapter's business now.
    await content().getDetail(ctx, 'why-treasuries-hold-bitcoin');
    expect(client.__buildersFor('content_items')[0].eq).toHaveBeenCalledWith(
      'slug',
      'why-treasuries-hold-bitcoin',
    );
  });

  it('reads no segments and no feedback for a plain unlinked draft', async () => {
    client.__setResponse('content_items', { data: detailRow(), error: null });

    const detail = await content().getDetail(ctx, 'c1');

    expect(detail).toMatchObject({ threadSegments: [], priorFeedback: [] });
    expect(client.__buildersFor('thread_segments')).toHaveLength(0);
    expect(client.__buildersFor('content_feedback')).toHaveLength(0);
  });

  it('reads segments for a thread and feedback for a social draft', async () => {
    client.__setResponse('content_items', {
      data: detailRow({ is_thread: true, social_account_id: 'acc-1' }),
      error: null,
    });
    client.__setResponse('thread_segments', {
      data: [{ id: 's1', body: 'One.' }],
      error: null,
    });
    client.__setResponse('content_feedback', {
      data: [
        { id: 'f1', verdict: 'negative', feedback: 'Too preachy.', created_at: '2026-08-18T00:00:00Z' },
      ],
      error: null,
    });

    const detail = await content().getDetail(ctx, 'c1');

    expect(detail?.threadSegments).toEqual([{ id: 's1', body: 'One.' }]);
    expect(detail?.priorFeedback).toEqual([
      { id: 'f1', verdict: 'negative', feedback: 'Too preachy.', createdAt: '2026-08-18T00:00:00Z' },
    ]);
  });

  it('is null for a draft that is gone', async () => {
    client.__setResponse('content_items', { data: null, error: null });

    expect(await content().getDetail(ctx, 'nope')).toBeNull();
  });

  it('reads a headline card: its words, Lex on the headline, and the square master', async () => {
    client.__setResponse('content_items', { data: detailRow(), error: null });
    client.__setResponse('content_images', {
      data: [
        imageRow({
          id: 'img-card',
          card_type: 'headline',
          headline: 'Discipline beats conviction.',
          kicker: 'MACRO',
          headline_verdict: { classification: 'educational', rationale: 'states', checked_at: '2026-11-20T00:00:00Z' },
          master_path: 'social-images/2026-11-20/g1/master-1x1.png',
        }),
      ],
      error: null,
    });
    client.__setResponse('content_image_requests', { data: null, error: null });

    const detail = await content().getDetail(ctx, 'c1');

    expect(detail?.image).toMatchObject({
      cardType: 'headline',
      headline: 'Discipline beats conviction.',
      kicker: 'MACRO',
      headlineVerdict: { classification: 'educational', rationale: 'states', checkedAt: '2026-11-20T00:00:00Z' },
      masterPath: 'social-images/2026-11-20/g1/master-1x1.png',
      artAspect: '1:1',
    });
  });

  it('returns the newest image not retired by a regenerate or remove, with its provenance', async () => {
    client.__setResponse('content_items', { data: detailRow(), error: null });
    client.__setResponse('content_images', {
      data: [imageRow({ id: 'img-new', review_outcome: 'regenerated' }), imageRow({ id: 'img-live', review_outcome: 'kept' })],
      error: null,
    });
    client.__setResponse('content_image_requests', {
      data: { id: 'req-1', action: 'regenerate', status: 'failed', error: 'Timed out.', created_at: '2026-11-08T01:00:00Z' },
      error: null,
    });

    const detail = await content().getDetail(ctx, 'c1');

    expect(detail?.image).toEqual({
      id: 'img-live',
      source: 'ai_generated',
      storagePath: 'social-images/2026-11-08/g1/linkedin-1200x627.png',
      masterPath: 'social-images/2026-11-08/g1/master-16x9.png',
      artAspect: '16:9',
      cardType: null,
      headline: null,
      kicker: null,
      headlineVerdict: null,
      generationGroupId: 'g1',
      altText: 'A sketch of a scale.',
      platformCrop: 'linkedin_1200x627',
      // A v1.0 motif brief: read without throwing, no concept to edit from.
      brief: null,
      tension: null,
      layout: null,
      motifKey: 'balance',
      reviewNote: null,
      candidateSetId: null,
      candidateIndex: null,
      isSelected: true,
      assembledPrompt: 'PROMPT',
      brandVisualVersion: '1.0',
      modelId: 'google/gemini-2.5-flash-image',
      costUsd: 0.039,
      isStyleAnchor: false,
      altTextVerdict: { classification: 'educational', rationale: 'plain', checkedAt: '2026-11-08T00:00:00Z' },
      createdAt: '2026-11-08T00:00:00Z',
    });
    expect(detail?.latestImageRequest).toEqual({
      id: 'req-1',
      action: 'regenerate',
      status: 'failed',
      error: 'Timed out.',
      createdAt: '2026-11-08T01:00:00Z',
    });
    expect(client.__buildersFor('content_images')[0].is).toHaveBeenCalledWith('thread_segment_id', null);
  });

  it('has no image and no master path for an upload', async () => {
    client.__setResponse('content_items', { data: detailRow(), error: null });
    client.__setResponse('content_images', {
      data: [imageRow({ source: 'upload', generation_group_id: null, alt_text_verdict: null, cost_usd: null })],
      error: null,
    });
    const detail = await content().getDetail(ctx, 'c1');
    expect(detail?.image).toMatchObject({ source: 'upload', masterPath: null, altTextVerdict: null, costUsd: null });

    client.__setResponse('content_images', { data: [], error: null });
    expect((await content().getDetail(ctx, 'c1'))?.image).toBeNull();
  });

  it('carries the reviewer\'s note from a reviewed concept, and none from a fallback', async () => {
    const concept = { tension: 't', symbol: 'A railway buffer stop', twist: 'gold', subject: 's', layout: 'hero_left', alt_text: 'a' };
    const review = { recognisable: 5, twist_visible: 4, on_hook: 5, physics_ok: true, note: 'A pun on the exact words.', total: 14, rank: 1 };
    client.__setResponse('content_items', { data: detailRow(), error: null });
    client.__setResponse('content_images', { data: [imageRow({ image_brief: { ...concept, hook: 'capital buffers', review } })], error: null });
    expect((await content().getDetail(ctx, 'c1'))?.image).toMatchObject({ reviewNote: 'A pun on the exact words.', tension: 't' });

    client.__setResponse('content_images', { data: [imageRow({ image_brief: { ...concept, hook: 'capital buffers', review: null } })], error: null });
    expect((await content().getDetail(ctx, 'c1'))?.image).toMatchObject({ reviewNote: null });
  });
});

describe('getSocialDraftCopy', () => {
  it('restricts the surface to the two social platforms', async () => {
    client.__setResponse('content_items', {
      data: {
        id: 'c1',
        title: 'A post',
        body: 'Body.',
        type: 'linkedin',
        is_thread: false,
        social_account_id: null,
        disclaimer_snippet_id: null,
      },
      error: null,
    });

    await content().getSocialDraftCopy(ctx, 'c1');

    // A newsletter has no copy surface; it reads as not found rather than
    // rendering an empty copy box.
    expect(client.__buildersFor('content_items')[0].in).toHaveBeenCalledWith('type', [
      'linkedin',
      'twitter_x',
    ]);
  });

  it('assembles the account name, segments and disclaimer', async () => {
    client.__setResponse('content_items', {
      data: {
        id: 'c1',
        title: 'A thread',
        body: null,
        type: 'twitter_x',
        is_thread: true,
        social_account_id: 'acc-1',
        disclaimer_snippet_id: 'snip-1',
      },
      error: null,
    });
    client.__setResponse('social_accounts', { data: { display_name: 'BTS on X' }, error: null });
    client.__setResponse('thread_segments', { data: [{ body: 'One.' }, { body: 'Two.' }], error: null });
    client.__setResponse('compliance_snippets', { data: { body: 'Not advice.' }, error: null });

    expect(await content().getSocialDraftCopy(ctx, 'c1')).toEqual({
      title: 'A thread',
      platform: 'twitter_x',
      accountName: 'BTS on X',
      body: null,
      isThread: true,
      segments: ['One.', 'Two.'],
      disclaimerText: 'Not advice.',
      image: null,
    });
  });

  it('carries the draft\'s current marked crop for download', async () => {
    client.__setResponse('content_items', {
      data: { id: 'c1', title: 'T', body: 'B', type: 'linkedin', is_thread: false, social_account_id: null, disclaimer_snippet_id: null },
      error: null,
    });
    client.__setResponse('content_images', {
      data: [imageRow({ review_outcome: 'removed', storage_path: 'social-images/old/linkedin-1200x627.png' }), imageRow()],
      error: null,
    });

    const copy = await content().getSocialDraftCopy(ctx, 'c1');
    expect(copy?.image).toEqual({ storagePath: 'social-images/2026-11-08/g1/linkedin-1200x627.png', altText: 'A sketch of a scale.', headline: null });
  });
});

describe('addDraftFeedback', () => {
  const socialItem = {
    id: 'c1',
    type: 'linkedin',
    body: 'The RBA held rates at 4.35%.',
    is_thread: false,
    social_account_id: 'acc-li',
    post_form: 'teach',
  };

  it('denormalises the platform and post form onto the row', async () => {
    // The distiller reads this row and must not need joins — the insert itself
    // is what wakes it, through Realtime.
    client.__setResponse('content_items', { data: socialItem, error: null });
    client.__setResponse('content_feedback', { data: null, error: null });

    expect(await content().addDraftFeedback('c1', { feedback: 'Too preachy.', verdict: 'negative' })).toBe(
      true,
    );

    expect(client.__buildersFor('content_feedback')[0].insert).toHaveBeenCalledWith(
      expect.objectContaining({
        content_item_id: 'c1',
        social_account_id: 'acc-li',
        platform: 'linkedin',
        post_form: 'teach',
        verdict: 'negative',
        feedback: 'Too preachy.',
        draft_excerpt: 'The RBA held rates at 4.35%.',
        created_by: 'director-1',
      }),
    );
  });

  it('snapshots a thread as its joined segments, not its lead', async () => {
    client.__setResponse('content_items', {
      data: { ...socialItem, is_thread: true, body: 'Lead.' },
      error: null,
    });
    client.__setResponse('thread_segments', {
      data: [{ id: 's1', body: 'One.' }, { id: 's2', body: 'Two.' }],
      error: null,
    });
    client.__setResponse('content_feedback', { data: null, error: null });

    await content().addDraftFeedback('c1', { feedback: 'Good thread.' });

    expect(client.__buildersFor('content_feedback')[0].insert).toHaveBeenCalledWith(
      expect.objectContaining({ draft_excerpt: 'One. Two.', verdict: null }),
    );
  });

  it('caps the excerpt so a long draft does not become the row', async () => {
    client.__setResponse('content_items', {
      data: { ...socialItem, body: 'x'.repeat(900) },
      error: null,
    });
    client.__setResponse('content_feedback', { data: null, error: null });

    await content().addDraftFeedback('c1', { feedback: 'Note.' });

    const [row] = client.__buildersFor('content_feedback')[0].insert.mock.calls[0];
    expect(row.draft_excerpt).toHaveLength(500);
  });

  it('reports false for a draft with no social account', async () => {
    client.__setResponse('content_items', {
      data: { ...socialItem, social_account_id: null },
      error: null,
    });

    expect(await content().addDraftFeedback('c1', { feedback: 'Note.' })).toBe(false);
    expect(client.__buildersFor('content_feedback')).toHaveLength(0);
  });
});

describe('createItem and setStatus', () => {
  it('inserts a new item with the pipeline defaults', async () => {
    client.__setResponse('content_items', { data: null, error: null });

    await content().createItem({
      title: 'A draft',
      type: 'linkedin',
      body: null,
      status: 'idea',
      scheduledFor: null,
      authorId: null,
    });

    expect(client.__buildersFor('content_items')[0].insert).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'A draft',
        status: 'idea',
        published_at: null,
        iteration_count: 0,
      }),
    );
  });

  it('moves an item between columns', async () => {
    client.__setResponse('content_items', { data: null, error: null });

    await content().setStatus('c1', 'archived');

    const builder = client.__buildersFor('content_items')[0];
    expect(builder.update).toHaveBeenCalledWith({ status: 'archived' });
    expect(builder.eq).toHaveBeenCalledWith('id', 'c1');
  });
});

// The same contract the fixture adapter passes. Rows arrive newest first, as the
// query orders them: an unselected candidate written after the selected one,
// then the selected one, then a removed image from an earlier run.
describeContentImagesContract({
  name: 'supabase',
  createBundle: () => {
    const fake = createFakeSupabase();
    fake.__setResponse('content_items', {
      data: {
        id: 'c-cand', title: 'T', type: 'linkedin', status: 'draft', body: 'B', is_thread: false,
        social_account_id: 'acc-li', disclaimer_snippet_id: null, scheduled_for: null, published_at: null,
        publish_error: null, created_at: '2026-11-08T00:00:00Z', updated_at: '2026-11-08T00:00:00Z',
      },
      error: null,
    });
    fake.__setResponse('content_images', {
      data: [
        imageRow({ id: 'img-b', generation_group_id: 'grp-b', candidate_set_id: 'set-1', candidate_index: 1, is_selected: false, storage_path: 'social-images/d/grp-b/linkedin-1200x627.png', created_at: '2026-11-08T00:00:02Z' }),
        imageRow({ id: 'img-a', generation_group_id: 'grp-a', candidate_set_id: 'set-1', candidate_index: 0, is_selected: true, storage_path: 'social-images/d/grp-a/linkedin-1200x627.png', created_at: '2026-11-08T00:00:01Z' }),
        imageRow({ id: 'img-old', generation_group_id: 'grp-old', candidate_set_id: 'set-0', is_selected: true, review_outcome: 'removed', storage_path: 'social-images/d/grp-old/linkedin-1200x627.png', created_at: '2026-11-07T00:00:00Z' }),
      ],
      error: null,
    });
    return createSupabaseRepositories(fake as unknown as PlatformSupabaseClient, principal);
  },
  draftId: 'c-cand',
  selectedGroupId: 'grp-a',
});
