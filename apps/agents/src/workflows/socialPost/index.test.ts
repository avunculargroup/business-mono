import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFakeSupabase, type FakeSupabaseClient } from '../../../test/mocks/supabase.js';

// Mock the heavy edges so the handler runs in isolation: the agents (which build
// memory/storage at import), the voice resolver, the email send, and the model
// request-context helper.
const fakeSupabase: FakeSupabaseClient = createFakeSupabase();
const editorGenerate = vi.fn();
const charlieGenerate = vi.fn();
const lexGenerate = vi.fn();
const sendSocialDraft = vi.fn();
const resolveVoiceContext = vi.fn();
const runImageStep = vi.fn();

vi.mock('@platform/db', () => ({ get supabase() { return fakeSupabase; } }));
vi.mock('@platform/voice', () => ({ resolveVoiceContext }));
vi.mock('../../agents/contentCreator/index.js', () => ({ charlie: { generate: charlieGenerate } }));
vi.mock('../../agents/editorial/index.js', () => ({ editor: { generate: editorGenerate } }));
vi.mock('../../agents/compliance/index.js', () => ({ lex: { generate: lexGenerate } }));
vi.mock('../../lib/sendSocialDraft.js', () => ({ sendSocialDraft }));
// Step 5b has its own suite (image.test.ts); here only its wiring is asserted.
vi.mock('./image.js', () => ({ runImageStep }));
vi.mock('../../config/model.js', () => ({
  stepRequestContext: vi.fn(() => ({})),
  dynamicModelFor: vi.fn(() => 'mock-model'),
}));

const { runSocialPost } = await import('./index.js');

const FOUNDER_ID = 'tm-chris';

const ROUTINE = {
  id: 'r1',
  name: 'Social posts — Chris Pollard',
  action_type: 'social_post_from_news',
  action_config: { founder_team_member_id: FOUNDER_ID, platforms: ['linkedin', 'twitter_x'], lookback_hours: 24 },
  frequency: 'daily',
  time_of_day: '09:00',
  timezone: 'Australia/Melbourne',
};

function wireHappyPath() {
  fakeSupabase.__setResponse('team_members', { data: { id: FOUNDER_ID, full_name: 'Chris Pollard' }, error: null });
  fakeSupabase.__setResponse('social_accounts', {
    data: [
      { id: 'acc-li', platform: 'linkedin', display_name: 'Chris Pollard' },
      { id: 'acc-x', platform: 'twitter_x', display_name: 'Chris Pollard' },
    ],
    error: null,
  });
  fakeSupabase.__setResponse('platform_specs', {
    data: [
      { platform: 'linkedin', max_chars: 3000, max_thread_segments: null, hashtag_guidance: null },
      { platform: 'twitter_x', max_chars: 280, max_thread_segments: 25, hashtag_guidance: null },
    ],
    error: null,
  });
  fakeSupabase.__setResponse('compliance_snippets', {
    data: [{ id: 'snip-ga', key: 'general_advice_warning' }],
    error: null,
  });
  fakeSupabase.__setResponse('news_items', {
    data: [
      {
        id: 'news-0',
        title: 'RBA holds the cash rate',
        url: 'https://news.example.com/0',
        summary: 'Rates unchanged.',
        key_points: ['held at 4.35%'],
        source_name: 'AFR',
        category: 'macro',
        relevance_score: 0.82,
        topic_tags: ['rba'],
        published_at: '2026-06-26T03:00:00Z',
      },
    ],
    error: null,
  });
  // content_items insert .select('id').single()
  fakeSupabase.__setResponse('content_items', { data: { id: 'ci-new' }, error: null });
  fakeSupabase.__setResponse('thread_segments', { data: null, error: null });
  fakeSupabase.__setResponse('agent_activity', { data: null, error: null });
}

beforeEach(() => {
  vi.clearAllMocks();
  fakeSupabase.__responses.clear();
  resolveVoiceContext.mockResolvedValue({
    profile: {
      persona: 'P',
      tone_attributes: [],
      vocabulary_do: [],
      vocabulary_avoid: [],
      signature_devices: [],
      format_notes: '',
    },
    bitcoinCapitalisationRule: null,
    missionSummary: null,
    contentPolicy: {},
    snippets: [],
  });
  editorGenerate.mockResolvedValue({ object: { story_index: 0, form: 'teach', rationale: 'fits Chris' } });
  // Grounded body (carries a figure) so the AI-tell linter does not trigger a
  // rewrite in the default happy path — the story's key point has "4.35%".
  charlieGenerate.mockResolvedValue({
    object: { is_thread: false, title: 'Holding the line', body: 'The RBA held rates at 4.35%.', segments: [], charlie_note: '' },
  });
  lexGenerate.mockResolvedValue({
    object: { classification: 'educational', needs_disclaimer: false, disclaimer_key: null, rationale: 'edu' },
  });
  sendSocialDraft.mockResolvedValue(true);
  runImageStep.mockResolvedValue({ outcome: { status: 'skipped', reason: 'quiet' }, images: new Map() });
});

describe('runSocialPost', () => {
  it('drafts a post per platform, persists them, and emails the founder', async () => {
    wireHappyPath();

    const outcome = await runSocialPost(ROUTINE);

    expect(outcome.status).toBe('success');
    const meta = outcome.result?.metadata as Record<string, unknown>;
    expect(meta['founder_name']).toBe('Chris Pollard');
    expect(meta['story_id']).toBe('news-0');
    expect(meta['form']).toBe('teach');
    const posts = meta['posts'] as Array<{ platform: string }>;
    expect(posts.map((p) => p.platform).sort()).toEqual(['linkedin', 'twitter_x']);
    expect(meta['emailed']).toBe(true);

    // Two content_items inserts (one per platform) — the recent-drafts reads use
    // the same table key, so filter to the builders whose insert() actually ran.
    const inserts = fakeSupabase.__buildersFor('content_items').filter((b) => b.insert.mock.calls.length > 0);
    expect(inserts.length).toBe(2);
    // Both platforms' drafts carry the story they came from, so the inbox pairs them.
    expect(inserts.map((b) => (b.insert.mock.calls[0][0] as { news_item_id: string }).news_item_id)).toEqual([
      'news-0',
      'news-0',
    ]);
    expect(sendSocialDraft).toHaveBeenCalledTimes(1);
    // Editor selection ran once; Charlie + Lex ran once per platform.
    expect(editorGenerate).toHaveBeenCalledTimes(1);
    expect(charlieGenerate).toHaveBeenCalledTimes(2);
    expect(lexGenerate).toHaveBeenCalledTimes(2);
  });

  it('fails cleanly when the founder has no active social accounts', async () => {
    wireHappyPath();
    fakeSupabase.__setResponse('social_accounts', { data: [], error: null });

    const outcome = await runSocialPost(ROUTINE);

    expect(outcome.status).toBe('failed');
    expect(outcome.error).toMatch(/no active founder social_accounts/i);
    expect(sendSocialDraft).not.toHaveBeenCalled();
  });

  it('succeeds with no posts when there is no fresh news', async () => {
    wireHappyPath();
    fakeSupabase.__setResponse('news_items', { data: [], error: null });

    const outcome = await runSocialPost(ROUTINE);

    expect(outcome.status).toBe('success');
    expect(outcome.result?.summary).toMatch(/no fresh news/i);
    expect(charlieGenerate).not.toHaveBeenCalled();
    expect(sendSocialDraft).not.toHaveBeenCalled();
  });

  it('drafts nothing when every fresh item has only background or opinion points', async () => {
    wireHappyPath();
    fakeSupabase.__setResponse('news_items', {
      data: [
        {
          id: 'news-0',
          title: 'RBA split over rates',
          url: 'https://news.example.com/0',
          summary: 'Minutes reveal the dissent.',
          key_points: [{ text: 'The RBA lifted the cash rate to 4.85% in a 6–3 vote', kind: 'background' }],
          source_name: 'Newsletter',
          category: 'macro',
          relevance_score: 0.9,
          topic_tags: ['rba'],
          published_at: '2026-11-17T18:52:35Z',
        },
      ],
      error: null,
    });

    const outcome = await runSocialPost(ROUTINE);

    expect(outcome.status).toBe('success');
    expect(outcome.result?.summary).toMatch(/no item .* has a new key point/i);
    expect(charlieGenerate).not.toHaveBeenCalled();
  });

  it('feeds recent openers and forms into the editor + Charlie prompts', async () => {
    wireHappyPath();
    // from('content_items') order: read(linkedin), read(twitter_x), insert(li), insert(x).
    fakeSupabase.__setResponses('content_items', [
      {
        data: [
          { title: 'Old', body: 'We keep saying the same thing.', is_thread: false, post_form: 'teach', created_at: '2026-07-11T00:00:00Z' },
        ],
        error: null,
      },
      { data: [], error: null },
      { data: { id: 'ci-li' }, error: null },
      { data: { id: 'ci-x' }, error: null },
    ]);

    await runSocialPost(ROUTINE);

    // The editor prompt (keyed on the LinkedIn selection account) carries the
    // rotation bias derived from that account's recent forms.
    const editorPrompt = editorGenerate.mock.calls[0][0][0].content as string;
    expect(editorPrompt).toContain('Recently used forms');
    expect(editorPrompt).toContain('teach');

    // The first Charlie draft (LinkedIn) carries the anti-repetition block.
    const liPrompt = charlieGenerate.mock.calls[0][0][0].content as string;
    expect(liPrompt).toContain('Do not repeat yourself');
    expect(liPrompt).toContain('We keep saying the same thing.');
  });

  describe('stories already posted about', () => {
    const newsRow = (id: string, title: string, topic_tags: string[]) => ({
      id,
      title,
      url: `https://news.example.com/${id}`,
      summary: 'Summary.',
      key_points: ['held at 4.35%'],
      source_name: 'AFR',
      category: 'macro',
      relevance_score: 0.8,
      topic_tags,
      published_at: '2026-12-17T03:00:00Z',
    });
    const recentGoldPost = {
      title: 'Gold',
      body: 'The RBA sold gold.',
      is_thread: false,
      post_form: 'contrarian_take',
      created_at: new Date().toISOString(),
      news_item_id: 'news-old',
    };
    const coveredRead = {
      data: [{ id: 'news-old', title: 'RBA sells half its gold', topic_tags: ['gold-reserves', 'rba-gold-sale', 'central-bank'] }],
      error: null,
    };

    it('drops a candidate on a subject posted about recently and tells the editor what was covered', async () => {
      wireHappyPath();
      // from('news_items') order: today's candidates, then the covered-stories read.
      fakeSupabase.__setResponses('news_items', [
        {
          data: [
            newsRow('news-0', 'Another outlet on the RBA gold sale', ['gold-reserves', 'rba-gold-sales', 'central-banks']),
            newsRow('news-1', 'ETF flows turn positive', ['etf-flows']),
          ],
          error: null,
        },
        coveredRead,
      ]);
      fakeSupabase.__setResponses('content_items', [
        { data: [recentGoldPost], error: null },
        { data: [], error: null },
        { data: { id: 'ci-li' }, error: null },
        { data: { id: 'ci-x' }, error: null },
      ]);
      // Index 0 of the list the editor saw.
      editorGenerate.mockResolvedValue({ object: { story_index: 0, form: 'teach', rationale: 'fits' } });

      const outcome = await runSocialPost(ROUTINE);

      expect(outcome.status).toBe('success');
      expect((outcome.result?.metadata as Record<string, unknown>)['story_id']).toBe('news-1');
      const editorPrompt = editorGenerate.mock.calls[0][0][0].content as string;
      expect(editorPrompt).toContain('## Already posted about recently');
      expect(editorPrompt).toContain('- RBA sells half its gold');
      expect(editorPrompt).not.toContain('Another outlet on the RBA gold sale');
    });

    it('drafts nothing when every fresh story repeats a recent subject', async () => {
      wireHappyPath();
      fakeSupabase.__setResponses('news_items', [
        { data: [newsRow('news-old', 'RBA sells half its gold', ['gold-reserves'])], error: null },
        coveredRead,
      ]);
      fakeSupabase.__setResponses('content_items', [
        { data: [recentGoldPost], error: null },
        { data: [], error: null },
      ]);

      const outcome = await runSocialPost(ROUTINE);

      expect(outcome.status).toBe('success');
      expect(outcome.result?.summary).toContain('repeats a subject');
      expect(editorGenerate).not.toHaveBeenCalled();
      expect(charlieGenerate).not.toHaveBeenCalled();
    });
  });

  it('feeds distilled feedback guidelines into the editor + Charlie prompts', async () => {
    wireHappyPath();
    fakeSupabase.__setResponse('account_feedback_guidelines', {
      data: [
        { social_account_id: 'acc-li', guidelines: ['Never open with a question.'] },
        { social_account_id: 'acc-x', guidelines: ['Skip hashtags.'] },
      ],
      error: null,
    });

    await runSocialPost(ROUTINE);

    // The editor sees the selection (LinkedIn) account's standing feedback.
    const editorPrompt = editorGenerate.mock.calls[0][0][0].content as string;
    expect(editorPrompt).toContain('Standing feedback');
    expect(editorPrompt).toContain('Never open with a question.');

    // Each Charlie draft carries its own account's guidelines block.
    const liPrompt = charlieGenerate.mock.calls[0][0][0].content as string;
    expect(liPrompt).toContain('Standing feedback from the founder');
    expect(liPrompt).toContain('Never open with a question.');
    const xPrompt = charlieGenerate.mock.calls[1][0][0].content as string;
    expect(xPrompt).toContain('Skip hashtags.');
    expect(xPrompt).not.toContain('Never open with a question.');
  });

  it('drafts without guidelines when the guidelines read fails', async () => {
    wireHappyPath();
    fakeSupabase.__setResponse('account_feedback_guidelines', {
      data: null,
      error: { message: 'down' },
    });

    const outcome = await runSocialPost(ROUTINE);

    expect(outcome.status).toBe('success');
    const liPrompt = charlieGenerate.mock.calls[0][0][0].content as string;
    expect(liPrompt).not.toContain('Standing feedback');
  });

  it('runs one rewrite pass when the first draft trips the AI-tell linter', async () => {
    wireHappyPath();
    // Single account to keep call-counting unambiguous.
    fakeSupabase.__setResponse('social_accounts', {
      data: [{ id: 'acc-li', platform: 'linkedin', display_name: 'Chris' }],
      error: null,
    });
    // First draft is ungrounded (no figure though the story has one) → rewrite; the
    // rewrite is clean.
    charlieGenerate
      .mockResolvedValueOnce({ object: { is_thread: false, title: 'T', body: 'Vague post, nothing concrete here.', segments: [], charlie_note: '' } })
      .mockResolvedValueOnce({ object: { is_thread: false, title: 'T', body: 'The RBA held at 4.35%.', segments: [], charlie_note: '' } });

    await runSocialPost(ROUTINE);

    expect(charlieGenerate).toHaveBeenCalledTimes(2); // first draft + one rewrite
    const rewritePrompt = charlieGenerate.mock.calls[1][0][0].content as string;
    expect(rewritePrompt).toContain('Rewrite — fix these AI-tells');
  });

  it('does not rewrite a clean, grounded draft', async () => {
    wireHappyPath();
    fakeSupabase.__setResponse('social_accounts', {
      data: [{ id: 'acc-li', platform: 'linkedin', display_name: 'Chris' }],
      error: null,
    });
    charlieGenerate.mockResolvedValue({
      object: { is_thread: false, title: 'T', body: 'The RBA held at 4.35% today.', segments: [], charlie_note: '' },
    });

    await runSocialPost(ROUTINE);

    expect(charlieGenerate).toHaveBeenCalledTimes(1); // no rewrite
  });

  it('still emails the founder when only one platform drafts successfully', async () => {
    wireHappyPath();
    // First Charlie call (linkedin) throws, second (twitter_x) succeeds.
    charlieGenerate
      .mockRejectedValueOnce(new Error('model down'))
      .mockResolvedValueOnce({
        object: { is_thread: false, title: 'X take', body: 'Short take.', segments: [], charlie_note: '' },
      });

    const outcome = await runSocialPost(ROUTINE);

    expect(outcome.status).toBe('success');
    const posts = (outcome.result?.metadata as Record<string, unknown>)['posts'] as unknown[];
    expect(posts).toHaveLength(1);
    expect(sendSocialDraft).toHaveBeenCalledTimes(1);
  });

  describe('image step (5b)', () => {
    it('runs once after every draft is persisted, with the LinkedIn copy, and puts each crop on its email card', async () => {
      wireHappyPath();
      fakeSupabase.__setResponses('content_items', [
        { data: [], error: null },
        { data: [], error: null },
        { data: { id: 'ci-li' }, error: null },
        { data: { id: 'ci-x' }, error: null },
      ]);
      runImageStep.mockResolvedValue({
        outcome: { status: 'generated', generation_group_id: 'g-1', motif_key: 'balance', cost_usd: 0.04 },
        images: new Map([
          ['ci-li', { url: 'https://signed.example/li.png', altText: 'A scale.' }],
          ['ci-x', { url: 'https://signed.example/x.png', altText: 'A scale.' }],
        ]),
      });

      const outcome = await runSocialPost(ROUTINE);

      expect(runImageStep).toHaveBeenCalledTimes(1);
      const params = runImageStep.mock.calls[0]![0];
      expect(params.posts).toEqual([
        { contentItemId: 'ci-li', platform: 'linkedin' },
        { contentItemId: 'ci-x', platform: 'twitter_x' },
      ]);
      expect(params.postCopy).toContain('The RBA held rates at 4.35%.');
      expect(params.accountIds).toEqual(['acc-li', 'acc-x']);
      // Called after both content_items inserts.
      const lastInsertOrder = Math.max(
        ...fakeSupabase.__buildersFor('content_items').map((b) => b.insert.mock.invocationCallOrder[0] ?? 0),
      );
      expect(runImageStep.mock.invocationCallOrder[0]).toBeGreaterThan(lastInsertOrder);

      const emailPosts = sendSocialDraft.mock.calls[0]![0].posts as Array<{ contentItemId: string; image?: { url: string } }>;
      expect(emailPosts.find((p) => p.contentItemId === 'ci-li')?.image?.url).toBe('https://signed.example/li.png');
      expect(emailPosts.find((p) => p.contentItemId === 'ci-x')?.image?.url).toBe('https://signed.example/x.png');

      const meta = outcome.result?.metadata as Record<string, unknown>;
      expect(meta['image']).toEqual({ status: 'generated', generation_group_id: 'g-1', motif_key: 'balance', cost_usd: 0.04 });
    });

    it('does not run when generate_image is false', async () => {
      wireHappyPath();
      const outcome = await runSocialPost({
        ...ROUTINE,
        action_config: { ...ROUTINE.action_config, generate_image: false },
      });
      expect(runImageStep).not.toHaveBeenCalled();
      expect((outcome.result?.metadata as Record<string, unknown>)['image']).toMatchObject({ status: 'disabled' });
    });

    it('never fails the run or blocks the email when the image step throws', async () => {
      wireHappyPath();
      runImageStep.mockRejectedValue(new Error('boom'));

      const outcome = await runSocialPost(ROUTINE);

      expect(outcome.status).toBe('success');
      expect(sendSocialDraft).toHaveBeenCalledTimes(1);
      expect((outcome.result?.metadata as Record<string, unknown>)['image']).toEqual({ status: 'failed', reason: 'boom' });
    });

    it('does not run when no draft persisted', async () => {
      wireHappyPath();
      charlieGenerate.mockRejectedValue(new Error('model down'));
      const outcome = await runSocialPost(ROUTINE);
      expect(outcome.status).toBe('failed');
      expect(runImageStep).not.toHaveBeenCalled();
    });
  });
});
