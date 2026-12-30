import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { SupabaseResponse } from '../../test/mocks/supabase.js';

// ── Mocks ──────────────────────────────────────────────────────────────────────
// ingestNewsItem hits news_items three times (ingestion_ref check, url check,
// insert) with different needed responses, so the shared single-response fake
// won't do — drive it from a per-call queue. rpc backs the semantic-dedup
// vector search.

const insertedRows: Array<Record<string, unknown>> = [];
let responseQueue: SupabaseResponse[] = [];
const rpcMock = vi.fn(async () => ({ data: [] as unknown[], error: null }));

function nextResponse(): SupabaseResponse {
  return responseQueue.shift() ?? { data: null, error: null };
}

const fakeSupabase = {
  from: vi.fn(() => {
    const resp = nextResponse();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const b: any = {};
    b.select = vi.fn(() => b);
    b.eq = vi.fn(() => b);
    b.limit = vi.fn(() => b);
    b.single = vi.fn(() => Promise.resolve(resp));
    b.insert = vi.fn((row: Record<string, unknown>) => {
      insertedRows.push(row);
      return b;
    });
    b.then = (onFulfilled: (v: SupabaseResponse) => unknown) => Promise.resolve(resp).then(onFulfilled);
    return b;
  }),
  rpc: rpcMock,
};

const embedMock = vi.fn(async () => [0.1, 0.2, 0.3]);
const scoreMock = vi.fn();

vi.mock('@platform/db', () => ({ get supabase() { return fakeSupabase; } }));
vi.mock('../lib/embedText.js', () => ({ embedText: embedMock }));
vi.mock('./newsRubric.js', () => ({
  scoreNewsItem: scoreMock,
  RUBRIC_VERSION: 'v1',
}));

const { ingestNewsItem, mergeTopics } = await import('./ingestNewsItem.js');

const SCORED = {
  relevanceScore: 0.84,
  dimensionScores: { material: 0.95, novelty: 0.7, citation: 0.8 },
  relevanceReasoning: 'central to the debasement thesis',
  summary: 'Gromen argues net interest expense crossed defence spending.',
  topics: ['fiscal-dominance', 'treasury-issuance'],
  suggestedCuratorNotes: 'Useful for the AU CFO macro brief.',
  flags: [] as string[],
  needsHumanReview: false,
  rubricVersion: 'v1',
};

function baseInput() {
  return {
    source: { id: 'src-1', name: 'Gromen Tree Rings', tier: 'tier_1' },
    title: 'Tree Rings — Treasury issuance',
    body: 'Long body about fiscal dominance and treasury issuance dynamics.',
    fallbackSummary: 'Fallback summary',
    category: 'macro' as const,
    keyPoints: [{ text: 'point a', kind: 'new' as const }, { text: 'point b', kind: 'background' as const }],
    topicTags: ['macro', 'Debasement'],
    australianRelevance: false,
    author: 'Luke Gromen',
    publishedAt: '2026-06-10T00:00:00.000Z',
    url: 'https://mail.local/gromen/abc123',
    canonicalUrl: 'https://tree-rings.example/view/123',
    ingestionRef: 'msg-abc-123@mail',
    hasPdfAttachment: false,
    attachmentCount: 0,
  };
}

beforeEach(() => {
  insertedRows.length = 0;
  responseQueue = [];
  fakeSupabase.from.mockClear();
  rpcMock.mockReset();
  rpcMock.mockResolvedValue({ data: [], error: null });
  embedMock.mockClear();
  embedMock.mockResolvedValue([0.1, 0.2, 0.3]);
  scoreMock.mockReset();
  scoreMock.mockResolvedValue(SCORED);
});

describe('mergeTopics', () => {
  it('dedupes case-insensitively, preserves order, drops blanks', () => {
    expect(mergeTopics(['Macro', 'etf'], ['macro', 'TREASURY', '  '])).toEqual(['macro', 'etf', 'treasury']);
  });
});

describe('ingestNewsItem', () => {
  it('skips on a matching ingestion_ref without embedding or inserting', async () => {
    responseQueue = [{ data: [{ id: 'existing' }], error: null }]; // ingestion_ref hit
    const res = await ingestNewsItem(baseInput());
    expect(res).toEqual({ status: 'duplicate', reason: 'ingestion_ref' });
    expect(embedMock).not.toHaveBeenCalled();
    expect(insertedRows).toHaveLength(0);
  });

  it('skips on an exact url match', async () => {
    responseQueue = [
      { data: [], error: null },               // ingestion_ref miss
      { data: [{ id: 'existing' }], error: null }, // url hit
    ];
    const res = await ingestNewsItem(baseInput());
    expect(res).toEqual({ status: 'duplicate', reason: 'url' });
    expect(scoreMock).not.toHaveBeenCalled();
    expect(insertedRows).toHaveLength(0);
  });

  it('skips on a semantic near-duplicate (>= 0.88)', async () => {
    responseQueue = [
      { data: [], error: null }, // ingestion_ref miss
      { data: [], error: null }, // url miss
    ];
    rpcMock.mockResolvedValue({ data: [{ title: 'Same story', summary: 's', similarity: 0.91, published_at: null }], error: null });
    const res = await ingestNewsItem(baseInput());
    expect(res).toEqual({ status: 'duplicate', reason: 'semantic' });
    expect(scoreMock).not.toHaveBeenCalled();
    expect(insertedRows).toHaveLength(0);
  });

  it("keeps a publisher's own report that matches a newsletter item, noting the match", async () => {
    responseQueue = [
      { data: [], error: null },               // ingestion_ref miss
      { data: [], error: null },               // url miss
      { data: { id: 'news-2' }, error: null }, // insert .select().single()
    ];
    rpcMock.mockResolvedValue({
      data: [{ id: 'tftc-1', title: 'The case for a 10% bitcoin allocation', summary: 's', similarity: 0.93, published_at: null }],
      error: null,
    });
    scoreMock.mockResolvedValue(SCORED);
    const res = await ingestNewsItem({ ...baseInput(), primarySource: true });
    expect(res.status).toBe('inserted');
    expect(insertedRows).toHaveLength(1);
    expect((insertedRows[0]!.rex_metadata as Record<string, unknown>).similar_item).toEqual({
      id: 'tftc-1',
      title: 'The case for a 10% bitcoin allocation',
      similarity: 0.93,
    });
  });

  it('names the matched item when it drops a semantic duplicate', async () => {
    responseQueue = [
      { data: [], error: null },
      { data: [], error: null },
    ];
    rpcMock.mockResolvedValue({ data: [{ id: 'n-9', title: 'Same', summary: 's', similarity: 0.9, published_at: null }], error: null });
    const res = await ingestNewsItem(baseInput());
    expect(res).toEqual({ status: 'duplicate', reason: 'semantic', matchedId: 'n-9' });
  });

  it('inserts a scored item and persists the rubric output', async () => {
    responseQueue = [
      { data: [], error: null },                 // ingestion_ref miss
      { data: [], error: null },                 // url miss
      { data: { id: 'news-1' }, error: null },   // insert .select().single()
    ];
    const res = await ingestNewsItem(baseInput());

    expect(res.status).toBe('inserted');
    expect(res.newsItemId).toBe('news-1');
    expect(res.relevanceScore).toBe(0.84);
    expect(res.scoringFailed).toBe(false);

    expect(insertedRows).toHaveLength(1);
    const row = insertedRows[0];
    expect(row).toMatchObject({
      source_id: 'src-1',
      ingestion_ref: 'msg-abc-123@mail',
      canonical_url: 'https://tree-rings.example/view/123',
      author: 'Luke Gromen',
      summary: SCORED.summary,                 // rubric summary wins over fallback
      relevance_score: 0.84,
      relevance_reasoning: SCORED.relevanceReasoning,
      curator_notes: SCORED.suggestedCuratorNotes,
      category: 'macro',
      status: 'new',
    });
    // topics merged from extractor + rubric, deduped/lowercased
    expect(row['topic_tags']).toEqual(['macro', 'debasement', 'fiscal-dominance', 'treasury-issuance']);
    expect(row['rex_metadata']).toMatchObject({
      dimension_scores: SCORED.dimensionScores,
      needs_human_review: false,
      rubric_version: 'v1',
    });
  });

  it('passes the vector-search neighbours to the scorer for the novelty check', async () => {
    responseQueue = [
      { data: [], error: null },
      { data: [], error: null },
      { data: { id: 'news-2' }, error: null },
    ];
    rpcMock.mockResolvedValue({ data: [{ title: 'Prior Gromen piece', summary: 'older', similarity: 0.6, published_at: '2026-05-01' }], error: null });
    await ingestNewsItem(baseInput());
    expect(scoreMock).toHaveBeenCalledWith(
      expect.objectContaining({
        similar: [{ title: 'Prior Gromen piece', summary: 'older', similarity: 0.6, published_at: '2026-05-01' }],
      }),
    );
  });

  it('still persists when scoring fails, with a null score and a scoring_failed flag', async () => {
    responseQueue = [
      { data: [], error: null },
      { data: [], error: null },
      { data: { id: 'news-3' }, error: null },
    ];
    scoreMock.mockResolvedValue(null);
    const res = await ingestNewsItem(baseInput());
    expect(res.status).toBe('inserted');
    expect(res.scoringFailed).toBe(true);
    expect(res.relevanceScore).toBeNull();
    const row = insertedRows[0];
    expect(row['relevance_score']).toBeNull();
    expect(row['summary']).toBe('Fallback summary'); // falls back to extractor summary
    expect(row['rex_metadata']).toEqual({ rubric_version: 'v1', scoring_failed: true });
  });

  it('uses the extractor summary and no curator note when the rubric leaves both blank', async () => {
    responseQueue = [
      { data: [], error: null },
      { data: [], error: null },
      { data: { id: 'news-3b' }, error: null },
    ];
    scoreMock.mockResolvedValue({ ...SCORED, summary: '', suggestedCuratorNotes: '' });
    const res = await ingestNewsItem(baseInput());
    expect(res.status).toBe('inserted');
    const row = insertedRows[0];
    expect(row['summary']).toBe('Fallback summary');
    expect(row['curator_notes']).toBeNull();
    expect(row['relevance_score']).toBe(SCORED.relevanceScore);
  });

  it('records extraction flags: rex_metadata, needs_human_review and a curator note after the rubric\'s', async () => {
    responseQueue = [
      { data: [], error: null },
      { data: [], error: null },
      { data: { id: 'news-4' }, error: null },
    ];
    await ingestNewsItem({ ...baseInput(), extractionFlags: ['no_new_key_points'] });
    const row = insertedRows[0]!;
    expect(row['status']).toBe('new');
    expect(row['rex_metadata']).toMatchObject({ extraction_flags: ['no_new_key_points'], needs_human_review: true });
    const notes = row['curator_notes'] as string;
    expect(notes.startsWith(SCORED.suggestedCuratorNotes)).toBe(true);
    expect(notes).toContain('not eligible as a post hook');
  });

  it('leaves rex_metadata and curator_notes untouched when there are no flags', async () => {
    responseQueue = [
      { data: [], error: null },
      { data: [], error: null },
      { data: { id: 'news-5' }, error: null },
    ];
    await ingestNewsItem({ ...baseInput(), extractionFlags: [] });
    const row = insertedRows[0]!;
    expect(row['curator_notes']).toBe(SCORED.suggestedCuratorNotes);
    expect(row['rex_metadata']).not.toHaveProperty('extraction_flags');
  });

  it('merges rexMetadataExtra into rex_metadata without clobbering the rubric output', async () => {
    responseQueue = [
      { data: [], error: null },
      { data: [], error: null },
      { data: { id: 'news-4' }, error: null },
    ];
    await ingestNewsItem({
      ...baseInput(),
      rexMetadataExtra: { from_newsletter_item_id: 'parent-1', from_newsletter_anchor_text: 'RBA holds' },
    });
    expect(insertedRows[0]!['rex_metadata']).toEqual({
      from_newsletter_item_id: 'parent-1',
      from_newsletter_anchor_text: 'RBA holds',
      dimension_scores: SCORED.dimensionScores,
      flags: SCORED.flags,
      needs_human_review: false,
      rubric_version: 'v1',
    });
  });

  it('keeps rexMetadataExtra on the scoring-failed branch', async () => {
    responseQueue = [
      { data: [], error: null },
      { data: [], error: null },
      { data: { id: 'news-5' }, error: null },
    ];
    scoreMock.mockResolvedValue(null);
    await ingestNewsItem({ ...baseInput(), rexMetadataExtra: { from_newsletter_item_id: 'parent-1' } });
    expect(insertedRows[0]!['rex_metadata']).toEqual({
      from_newsletter_item_id: 'parent-1',
      rubric_version: 'v1',
      scoring_failed: true,
    });
  });

  it('forwards rubricScopeKey to the scorer, and omits it by default', async () => {
    responseQueue = [
      { data: [], error: null },
      { data: [], error: null },
      { data: { id: 'news-6' }, error: null },
    ];
    await ingestNewsItem({ ...baseInput(), rubricScopeKey: 'newsletterLinks.rubric_score' });
    expect(scoreMock).toHaveBeenCalledWith(
      expect.objectContaining({ scopeKey: 'newsletterLinks.rubric_score' }),
    );

    scoreMock.mockClear();
    responseQueue = [
      { data: [], error: null },
      { data: [], error: null },
      { data: { id: 'news-7' }, error: null },
    ];
    await ingestNewsItem(baseInput());
    expect(scoreMock).toHaveBeenCalledWith(expect.objectContaining({ scopeKey: undefined }));
  });

  it('treats a unique-violation race on insert as a duplicate', async () => {
    responseQueue = [
      { data: [], error: null },
      { data: [], error: null },
      { data: null, error: { code: '23505', message: 'duplicate key' } as { message: string } },
    ];
    const res = await ingestNewsItem(baseInput());
    expect(res.status).toBe('duplicate');
    expect(res.reason).toBe('unique_violation');
  });

  it('does not run the ingestion_ref check when no ref is provided', async () => {
    responseQueue = [
      { data: [], error: null },               // url miss (first news_items call)
      { data: { id: 'news-4' }, error: null }, // insert
    ];
    const input = { ...baseInput(), ingestionRef: null };
    const res = await ingestNewsItem(input);
    expect(res.status).toBe('inserted');
    const row = insertedRows[0];
    expect(row['ingestion_ref']).toBeNull();
  });

  it('reuses a precomputed embedding instead of calling embedText', async () => {
    responseQueue = [
      { data: [], error: null },                 // ingestion_ref miss
      { data: [], error: null },                 // url miss
      { data: { id: 'news-5' }, error: null },   // insert
    ];
    const input = { ...baseInput(), precomputedEmbedding: [0.7, 0.8, 0.9] };
    const res = await ingestNewsItem(input);
    expect(res.status).toBe('inserted');
    expect(embedMock).not.toHaveBeenCalled();
    // the caller's vector is what gets searched and persisted
    expect(rpcMock).toHaveBeenCalledWith(
      'vector_search_news',
      expect.objectContaining({ query_embedding: [0.7, 0.8, 0.9] }),
    );
    expect(insertedRows[0]['embedding']).toEqual([0.7, 0.8, 0.9]);
  });

  it('persists a caller-supplied status override', async () => {
    responseQueue = [
      { data: [], error: null },
      { data: [], error: null },
      { data: { id: 'news-6' }, error: null },
    ];
    const input = { ...baseInput(), status: 'extraction_failed' as const };
    await ingestNewsItem(input);
    expect(insertedRows[0]['status']).toBe('extraction_failed');
  });

  it('persists the paywall flag, and null when the caller did not check', async () => {
    responseQueue = [
      { data: [], error: null },
      { data: [], error: null },
      { data: { id: 'news-8' }, error: null },
      { data: [], error: null },
      { data: [], error: null },
      { data: { id: 'news-9' }, error: null },
    ];
    await ingestNewsItem({ ...baseInput(), paywalled: true });
    await ingestNewsItem({ ...baseInput(), url: 'https://mail.local/gromen/other' });
    expect(insertedRows[0]['paywalled']).toBe(true);
    expect(insertedRows[1]['paywalled']).toBeNull();
  });

  it('skips the ingestion_ref check for a source-less item and inserts a null source_id', async () => {
    responseQueue = [
      { data: [], error: null },               // url miss (ingestion_ref check skipped — no source id)
      { data: { id: 'news-7' }, error: null }, // insert
    ];
    // A web/Tavily item: has a Message-ID-less ref carried over but no news_sources row.
    const input = { ...baseInput(), source: { id: null, name: 'Some Site', tier: null } };
    const res = await ingestNewsItem(input);
    expect(res.status).toBe('inserted');
    expect(insertedRows[0]['source_id']).toBeNull();
  });
});
