import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFakeSupabase, type FakeSupabaseClient } from '../../../test/mocks/supabase.js';
import type { ComplianceVerdict } from '../../agents/compliance/index.js';

const fakeSupabase: FakeSupabaseClient = createFakeSupabase();
const charlieGenerate = vi.fn();
const lexGenerate = vi.fn();

vi.mock('@platform/db', () => ({
  get supabase() { return fakeSupabase; },
}));
vi.mock('../../agents/contentCreator/index.js', () => ({ charlie: { generate: charlieGenerate } }));
vi.mock('../../agents/compliance/index.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../agents/compliance/index.js')>();
  return { ...actual, lex: { generate: lexGenerate } };
});

const { draftClientReports } = await import('./index.js');

const PASS: ComplianceVerdict = {
  passes: true,
  flags: [],
  rationale: 'States what the report found, attributed.',
  suggested_rewrite: null,
};

const BODY = 'The BIS reports that real yields rose past their July 2007 highs. '.repeat(20);

const report = (over: Record<string, unknown> = {}) => ({
  id: 'r1',
  title: 'BIS Quarterly Review, December 2026',
  publisher: 'BIS — Research papers',
  published_at: '2026-12-29',
  published_at_source: 'scraped',
  source_url: 'https://www.bis.org/publ/qtrpdf/r_qt2612.htm',
  canonical_url: null,
  file_format: 'html',
  page_count: null,
  body: BODY,
  news_item_id: 'n1',
  ...over,
});

const DRAFT = {
  kind: 'Quarterly review',
  summary: 'The BIS reports that real yields rose past their July 2007 highs.',
  key_points: ['Inflation picked up again.', 'Borrowing costs rose.'],
};

function inserts(): Record<string, unknown>[] {
  return fakeSupabase
    .__buildersFor('client_reports')
    .flatMap((b) => b.insert.mock.calls.map((c) => c[0] as Record<string, unknown>));
}

function seed(reports: unknown[], drafted: unknown[] = [], scores = [{ id: 'n1', relevance_score: 0.84 }]) {
  fakeSupabase.__setResponse('reports', { data: reports, error: null });
  fakeSupabase.__setResponses('client_reports', [
    { data: drafted, error: null },
    { data: { id: 'c1' }, error: null },
  ]);
  fakeSupabase.__setResponse('news_items', { data: scores, error: null });
}

beforeEach(() => {
  charlieGenerate.mockReset();
  lexGenerate.mockReset();
  fakeSupabase.from.mockClear();
  fakeSupabase.__builders.length = 0;
  fakeSupabase.__responses.clear();
  charlieGenerate.mockResolvedValue({ object: DRAFT });
  lexGenerate.mockResolvedValue({ object: PASS });
});

describe('draftClientReports', () => {
  it('writes a lex_review row linked to the publisher, with its checks', async () => {
    seed([report()]);

    await expect(draftClientReports()).resolves.toBe(1);

    expect(charlieGenerate.mock.calls[0]![1]).toMatchObject({ toolChoice: 'none' });
    expect(charlieGenerate.mock.calls[0]![0][0].content).toContain('real yields rose');

    expect(inserts()[0]).toMatchObject({
      report_id: 'r1',
      slug: 'bis-quarterly-review-december-2026',
      publisher_name: 'Bank for International Settlements',
      report_kind: 'Quarterly review',
      published_on: '2026-12-29',
      source_url: 'https://www.bis.org/publ/qtrpdf/r_qt2612.htm',
      file_format: 'html',
      summary: DRAFT.summary,
      key_points: DRAFT.key_points,
      status: 'lex_review',
      lex_verdict: PASS,
      copy_flags: [],
    });

    const activity = fakeSupabase.__buildersFor('agent_activity')[0]!.insert.mock.calls[0]![0];
    expect(activity).toMatchObject({ agent_name: 'lex', entity_type: 'client_reports', entity_id: 'c1' });
  });

  it('prefers the canonical address, and never a stored copy', async () => {
    seed([report({ canonical_url: 'https://www.bis.org/publ/qtrpdf/r_qt2612.htm#canonical' })]);

    await draftClientReports();

    expect(inserts()[0]!.source_url).toBe('https://www.bis.org/publ/qtrpdf/r_qt2612.htm#canonical');
    expect(Object.keys(inserts()[0]!)).not.toContain('storage_path');
  });

  it('skips a report already drafted, and one the feed scored as off topic', async () => {
    seed(
      [report(), report({ id: 'r2', news_item_id: 'n2' })],
      [{ report_id: 'r1' }],
      [{ id: 'n1', relevance_score: 0.84 }, { id: 'n2', relevance_score: 0.2 }],
    );

    await expect(draftClientReports()).resolves.toBe(0);
    expect(charlieGenerate).not.toHaveBeenCalled();
  });

  it('routes the draft to a human when Lex fails', async () => {
    seed([report()]);
    lexGenerate.mockRejectedValue(new Error('timeout'));

    await draftClientReports();

    expect(inserts()[0]!.lex_verdict).toMatchObject({ passes: false });
    expect(inserts()[0]!.status).toBe('lex_review');
  });

  it('writes nothing when Charlie returns no summary', async () => {
    seed([report()]);
    charlieGenerate.mockResolvedValue({ object: { kind: '', summary: '', key_points: [] } });

    await expect(draftClientReports()).resolves.toBe(0);
    expect(inserts()).toHaveLength(0);
  });
});
