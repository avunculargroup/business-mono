import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFakeSupabase, type FakeSupabaseClient } from '../../../test/mocks/supabase.js';
import type { ComplianceVerdict } from '../../agents/compliance/index.js';

const fakeSupabase: FakeSupabaseClient = createFakeSupabase();
const charlieGenerate = vi.fn();
const lexGenerate = vi.fn();
const fetchExecute = vi.fn();

vi.mock('@platform/db', () => ({
  get supabase() { return fakeSupabase; },
}));
vi.mock('../../agents/contentCreator/index.js', () => ({ charlie: { generate: charlieGenerate } }));
vi.mock('../../agents/researcher/tools.js', () => ({ fetchUrl: { execute: fetchExecute } }));
vi.mock('../../agents/compliance/index.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../agents/compliance/index.js')>();
  return { ...actual, lex: { generate: lexGenerate } };
});

const { draftLibraryBrief } = await import('./index.js');

const PASS: ComplianceVerdict = {
  passes: true,
  flags: [],
  rationale: 'Explains the rule in the third person.',
  suggested_rewrite: null,
};

const BRIEF = {
  id: 'b1',
  section_id: 's1',
  title: 'The sole purpose test',
  scope: 'What the test requires and how it applies to bitcoin.',
  source_urls: ['https://www.ato.gov.au/a', 'https://www.ato.gov.au/b'],
  requested_by: 'director-1',
  status: 'drafting',
};

const SECTION = { key: 'smsf_rules', title: 'SMSF rules that apply', client_type: 'smsf' };

/** An entry-shaped body: a lede, a heading, and enough words. */
function entryBody(extra = ''): string {
  const filler = 'The fund is maintained to provide retirement benefits to members. '.repeat(16);
  return `The sole purpose test requires the fund to be maintained for retirement benefits.\n\n## What it means\n\n${filler}${extra}`;
}

const DRAFT = {
  title: 'The sole purpose test',
  body: entryBody(),
  regulatory_references: ['SIS Act 1993 s 62 (sole purpose test)', ' '],
};

function briefUpdates(): Record<string, unknown>[] {
  return fakeSupabase
    .__buildersFor('client_library_briefs')
    .flatMap((b) => b.update.mock.calls.map((c) => c[0] as Record<string, unknown>));
}

function entryInserts(): Record<string, unknown>[] {
  return fakeSupabase
    .__buildersFor('client_library_entries')
    .flatMap((b) => b.insert.mock.calls.map((c) => c[0] as Record<string, unknown>));
}

beforeEach(() => {
  charlieGenerate.mockReset();
  lexGenerate.mockReset();
  fetchExecute.mockReset();
  fakeSupabase.from.mockClear();
  fakeSupabase.__builders.length = 0;
  fakeSupabase.__responses.clear();

  fakeSupabase.__setResponses('client_library_briefs', [{ data: BRIEF, error: null }]);
  fakeSupabase.__setResponse('client_library_sections', { data: SECTION, error: null });
  fakeSupabase.__setResponses('client_library_entries', [
    { data: [{ title: 'Before an SMSF holds bitcoin', sort_order: 10 }], error: null },
    { data: { id: 'e1' }, error: null },
  ]);
  fetchExecute.mockImplementation(async ({ url }: { url: string }) => ({
    title: `Page ${url.slice(-1)}`,
    markdown: `What the page at ${url} says.`,
  }));
  charlieGenerate.mockResolvedValue({ object: DRAFT });
  lexGenerate.mockResolvedValue({ object: PASS });
});

describe('draftLibraryBrief', () => {
  it('drafts from the sources and writes a lex_review entry with its checks', async () => {
    await draftLibraryBrief('b1');

    expect(charlieGenerate.mock.calls[0]![1]).toMatchObject({ toolChoice: 'none' });
    const prompt = charlieGenerate.mock.calls[0]![0][0].content as string;
    expect(prompt).toContain('What the page at https://www.ato.gov.au/a says.');
    expect(prompt).toContain('- Before an SMSF holds bitcoin');
    expect(prompt).toContain('SMSF trustees');

    const lexPrompt = lexGenerate.mock.calls[0]![0][0].content as string;
    expect(lexPrompt).toContain('more strictly');

    const [entry] = entryInserts();
    expect(entry).toMatchObject({
      section_id: 's1',
      slug: 'the-sole-purpose-test',
      title: 'The sole purpose test',
      status: 'lex_review',
      sort_order: 20,
      created_by: 'director-1',
      brief_id: 'b1',
      regulatory_references: ['SIS Act 1993 s 62 (sole purpose test)'],
      lex_verdict: PASS,
      copy_flags: [],
      draft_sources: [
        { url: 'https://www.ato.gov.au/a', title: 'Page a', read: true },
        { url: 'https://www.ato.gov.au/b', title: 'Page b', read: true },
      ],
    });

    expect(briefUpdates().at(-1)).toMatchObject({ status: 'drafted', entry_id: 'e1', error: null });

    const activity = fakeSupabase.__buildersFor('agent_activity')[0]!.insert.mock.calls[0]![0];
    expect(activity).toMatchObject({ agent_name: 'lex', entity_type: 'client_library_entries', entity_id: 'e1' });
  });

  it('flags copy that breaks the rules, without stopping the draft', async () => {
    charlieGenerate.mockResolvedValue({
      object: { ...DRAFT, body: entryBody('Trustees should hold it, rather than sell it.') },
    });

    await draftLibraryBrief('b1');

    expect(entryInserts()[0]!.copy_flags).toEqual([
      { rule: '"rather than"', match: 'rather than' },
      { rule: '"should"', match: 'should' },
    ]);
  });

  it('records a source it could not read, and drafts from the rest', async () => {
    fetchExecute.mockImplementation(async ({ url }: { url: string }) => {
      if (url.endsWith('b')) throw new Error('404');
      return { title: 'Page a', markdown: 'Text.' };
    });

    await draftLibraryBrief('b1');

    expect(entryInserts()[0]!.draft_sources).toEqual([
      { url: 'https://www.ato.gov.au/a', title: 'Page a', read: true },
      { url: 'https://www.ato.gov.au/b', title: null, read: false },
    ]);
  });

  it('fails the brief when no source can be read, and writes no entry', async () => {
    fetchExecute.mockRejectedValue(new Error('down'));

    await draftLibraryBrief('b1');

    expect(charlieGenerate).not.toHaveBeenCalled();
    expect(entryInserts()).toEqual([]);
    expect(briefUpdates().at(-1)).toMatchObject({ status: 'failed' });
    expect(String(briefUpdates().at(-1)!.error)).toContain('None of the sources');
  });

  it('fails the brief when Charlie returns no body', async () => {
    charlieGenerate.mockResolvedValue({ object: { title: '', body: ' ', regulatory_references: [] } });

    await draftLibraryBrief('b1');

    expect(entryInserts()).toEqual([]);
    expect(briefUpdates().at(-1)).toMatchObject({ status: 'failed' });
  });

  it("fails the brief, writing no entry, when Charlie returns his working notes", async () => {
    charlieGenerate.mockResolvedValue({
      object: { ...DRAFT, body: 'Let me start by searching the knowledge base, then draft this entry.' },
    });

    await draftLibraryBrief('b1');

    expect(entryInserts()).toEqual([]);
    expect(briefUpdates().at(-1)).toMatchObject({ status: 'failed' });
    expect(String(briefUpdates().at(-1)!.error)).toContain('not an entry');
  });

  it('routes the draft to a human when Lex errors (fails safe)', async () => {
    lexGenerate.mockRejectedValue(new Error('model down'));

    await draftLibraryBrief('b1');

    expect(entryInserts()[0]!.lex_verdict).toMatchObject({ passes: false });
  });

  it('numbers the slug when the title is already taken', async () => {
    fakeSupabase.__setResponses('client_library_entries', [
      { data: [], error: null },
      { data: null, error: { code: '23505', message: 'duplicate key' } as { message: string } },
      { data: { id: 'e2' }, error: null },
    ]);

    await draftLibraryBrief('b1');

    expect(entryInserts().map((e) => e.slug)).toEqual(['the-sole-purpose-test', 'the-sole-purpose-test-2']);
    expect(briefUpdates().at(-1)).toMatchObject({ status: 'drafted', entry_id: 'e2' });
  });

  it('fails the brief, rather than leaving it drafting, when the insert errors', async () => {
    fakeSupabase.__setResponses('client_library_entries', [
      { data: [], error: null },
      { data: null, error: { code: '42501', message: 'permission denied' } as { message: string } },
    ]);

    await draftLibraryBrief('b1');

    expect(briefUpdates().at(-1)).toMatchObject({ status: 'failed' });
  });
});
