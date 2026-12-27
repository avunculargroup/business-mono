import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFakeSupabase, type FakeSupabaseClient } from '@/test/mocks/supabase';

const { revalidatePath } = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath }));

let supabase: FakeSupabaseClient;
vi.mock('@/lib/action', () => ({
  getAuthedClient: vi.fn(async () => ({ ok: true, supabase, user: { id: 'director-1' } })),
}));

import {
  addLawSource,
  createLawEntry,
  recordStandingCheck,
  removeLawSource,
  updateLawEntryBody,
} from './clientLaw';

function firstCall(table: string, method: 'insert' | 'update'): Record<string, unknown> {
  const builder = supabase.__buildersFor(table).find((one) => one[method].mock.calls.length > 0);
  return builder![method].mock.calls[0]![0] as Record<string, unknown>;
}

beforeEach(() => {
  supabase = createFakeSupabase();
  supabase.__setResponse('client_law_entries', { data: null, error: null });
  supabase.__setResponse('client_law_sources', { data: null, error: null });
  revalidatePath.mockClear();
});

describe('createLawEntry', () => {
  const entry = {
    slug: 'asic-v-web3-ventures',
    kind: 'case' as const,
    title: 'ASIC v Web3 Ventures Pty Ltd',
    citation: '[2026] HCA 21',
    authority: 'High Court of Australia',
    datedOn: '2026-06-17',
    summary: 'The High Court on whether a yield product was a financial product.',
    body: '',
    stillOpen: '',
    standing: 'current',
    standingNote: '',
    compilation: 'ignored for a case',
    inForceFrom: '',
    clientType: 'both' as const,
    aliases: 'Block Earner, Web3 Ventures',
    relatedSlugs: '',
  };

  it('creates a draft with its first standing check, splitting the comma lists', async () => {
    expect(await createLawEntry(entry)).toEqual({ success: true });

    const row = firstCall('client_law_entries', 'insert');
    expect(row.status).toBe('draft');
    expect(row.aliases).toEqual(['Block Earner', 'Web3 Ventures']);
    expect(row.compilation).toBeNull();
    expect(row.standing_checked_at).toEqual(expect.any(String));
    expect(row.standing_check_due).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('refuses a standing that does not fit the kind', async () => {
    const result = await createLawEntry({ ...entry, standing: 'in_force' });
    expect(result.error).toMatch(/standing/);
  });

  it('refuses a slug the client route could not hold', async () => {
    const result = await createLawEntry({ ...entry, slug: 'Block Earner' });
    expect(result.error).toMatch(/slug/);
  });
});

describe('updateLawEntryBody', () => {
  it('will not edit a published entry', async () => {
    supabase.__setResponse('client_law_entries', { data: { id: 'e1', status: 'published' }, error: null });
    const result = await updateLawEntryBody('e1', 'new body');
    expect(result.error).toMatch(/live/);
  });
});

describe('addLawSource', () => {
  it('says plainly when the site is not an official source', async () => {
    supabase.__setResponse('client_law_sources', {
      data: null,
      error: { message: 'client_law_sources: example.com is not a listed primary or official source' },
    });
    const result = await addLawSource({
      entryId: 'e1',
      title: 'A blog post',
      url: 'https://example.com/post',
      sourceName: 'A blog',
      isPrimary: false,
    });
    expect(result.error).toMatch(/not on the list of official sources/);
  });

  it('wants an https link', async () => {
    const result = await addLawSource({
      entryId: 'e1',
      title: 'Judgment',
      url: 'http://hcourt.gov.au/x',
      sourceName: 'High Court',
      isPrimary: true,
    });
    expect(result.error).toMatch(/https/);
  });
});

describe('removeLawSource', () => {
  it('keeps the last primary source on a published entry', async () => {
    supabase.__setResponses('client_law_sources', [
      { data: { id: 's1', entry_id: 'e1', is_primary: true, client_law_entries: { status: 'published' } }, error: null },
      { data: null, count: 1, error: null },
    ]);
    const result = await removeLawSource('s1');
    expect(result.error).toMatch(/primary source/);
  });
});

describe('recordStandingCheck', () => {
  it('adds a dated history line when the standing moved', async () => {
    supabase.__setResponse('client_law_entries', {
      data: { id: 'e1', kind: 'case', standing: 'current', history: [], status: 'published' },
      error: null,
    });
    const result = await recordStandingCheck({
      id: 'e1',
      standing: 'under_appeal',
      standingNote: 'Special leave granted.',
      historyNote: 'Special leave to appeal granted',
    });
    expect(result).toEqual({ success: true });

    const patch = firstCall('client_law_entries', 'update');
    expect(patch.standing).toBe('under_appeal');
    expect(patch.history).toEqual([{ on: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), note: 'Special leave to appeal granted' }]);
  });

  it('only dates the check when nothing moved', async () => {
    supabase.__setResponse('client_law_entries', {
      data: { id: 'e1', kind: 'legislation', standing: 'in_force', history: [], status: 'published' },
      error: null,
    });
    await recordStandingCheck({ id: 'e1', standing: 'in_force', standingNote: '', historyNote: '' });

    const patch = firstCall('client_law_entries', 'update');
    expect(patch).not.toHaveProperty('history');
    expect(patch.standing_checked_at).toEqual(expect.any(String));
  });

  it('asks what changed before it moves the standing', async () => {
    supabase.__setResponse('client_law_entries', {
      data: { id: 'e1', kind: 'case', standing: 'current', history: [], status: 'published' },
      error: null,
    });
    const result = await recordStandingCheck({ id: 'e1', standing: 'overturned', standingNote: '', historyNote: '' });
    expect(result.error).toMatch(/what changed/);
  });
});
