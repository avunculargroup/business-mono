import { describe, it, expect, vi, beforeEach } from 'vitest';
// executeRoutine declares a schedule, which auto-promotes it to Mastra's evented
// engine; that engine module must be loaded before the workflow is constructed.
import '@mastra/core/workflows/evented';
import { createFakeSupabase, type FakeSupabaseClient } from '../../test/mocks/supabase.js';

// The news judge lives in executeRoutineWorkflow, which pulls in @platform/db
// and several agents at module load. Mock the heavy edges (as
// newsCuration.test.ts does) and the Agent class, so the judge's generate call
// can be scripted.
const fakeSupabase: FakeSupabaseClient = createFakeSupabase();
const judgeGenerate = vi.fn();

vi.mock('@mastra/core/agent', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mastra/core/agent')>()),
  Agent: class {
    generate = judgeGenerate;
  },
}));
vi.mock('@platform/db', () => ({ get supabase() { return fakeSupabase; } }));
vi.mock('../agents/researcher/index.js', () => ({ rex: { generate: vi.fn() } }));
vi.mock('../agents/contentCreator/index.js', () => ({ charlie: { generate: vi.fn() } }));
vi.mock('../agents/editorial/index.js', () => ({ editor: { generate: vi.fn() } }));
vi.mock('../agents/researcher/tools.js', () => ({ fetchUrl: vi.fn() }));
vi.mock('./startNewsletterRun.js', () => ({ startNewsletterRun: vi.fn() }));
vi.mock('../lib/transcripts/resolveTranscript.js', () => ({ resolveTranscript: vi.fn() }));
vi.mock('../lib/transcripts/store.js', () => ({
  insertEpisode: vi.fn(),
  updateEpisode: vi.fn(),
  fetchExistingGuids: vi.fn(),
  storeAvailableTranscript: vi.fn(),
}));
vi.mock('../config/model.js', () => ({
  stepRequestContext: vi.fn(() => ({})),
  dynamicModelFor: vi.fn(() => 'mock-model'),
}));

const { newsJudgeSchema, rankNewsCandidates } = await import('./executeRoutineWorkflow.js');

const candidates = Array.from({ length: 8 }, (_, i) => ({
  index: i,
  title: `Story ${i}`,
  source: 'CoinDesk',
  summary: 'Snippet.',
  score: 0.5,
  published_at: null,
}));
const input = { category: 'macro' as const, candidates, max: 6 };
const promptOf = (call: number) => judgeGenerate.mock.calls[call]?.[0][0].content as string;

describe('newsJudgeSchema', () => {
  // On 17 Dec the model returned {"shortlist":[]} and min(1) threw, which read
  // as a broken judge in the logs.
  it('accepts an empty shortlist', () => {
    expect(newsJudgeSchema.safeParse({ shortlist: [] }).success).toBe(true);
  });

  it('accepts more entries than the cap, which the ingest slices', () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ index: i }));
    expect(newsJudgeSchema.safeParse({ shortlist: many }).success).toBe(true);
  });
});

describe('rankNewsCandidates', () => {
  beforeEach(() => {
    judgeGenerate.mockReset();
  });

  it('returns the first non-empty shortlist without retrying', async () => {
    judgeGenerate.mockResolvedValueOnce({ object: { shortlist: [{ index: 2 }, { index: 5 }] } });

    const result = await rankNewsCandidates(input);

    expect(result.data?.shortlist).toEqual([{ index: 2 }, { index: 5 }]);
    expect(judgeGenerate).toHaveBeenCalledTimes(1);
  });

  it('retries an empty shortlist once, saying it was empty', async () => {
    judgeGenerate.mockResolvedValueOnce({ object: { shortlist: [] } });
    judgeGenerate.mockResolvedValueOnce({ object: { shortlist: [{ index: 1 }] } });

    const result = await rankNewsCandidates(input);

    expect(result.data?.shortlist).toEqual([{ index: 1 }]);
    expect(judgeGenerate).toHaveBeenCalledTimes(2);
    expect(promptOf(1)).toContain('returned an empty shortlist');
  });

  it('treats a second empty shortlist as nothing relevant, not a failure', async () => {
    judgeGenerate.mockResolvedValue({ object: { shortlist: [] } });

    const result = await rankNewsCandidates(input);

    expect(result.data).toEqual({ shortlist: [] });
    expect(result.reason).toBeNull();
  });

  it('still reports a failure when both attempts throw', async () => {
    judgeGenerate.mockRejectedValue(new Error('still wrong'));

    const result = await rankNewsCandidates(input);

    expect(result.data).toBeNull();
    expect(result.reason).toBe('still wrong');
  });

  it('does not count an empty first answer as the result when the retry throws', async () => {
    judgeGenerate.mockResolvedValueOnce({ object: { shortlist: [] } });
    judgeGenerate.mockRejectedValueOnce(new Error('bad json'));

    const result = await rankNewsCandidates(input);

    expect(result.data).toBeNull();
    expect(result.reason).toBe('bad json');
  });
});
