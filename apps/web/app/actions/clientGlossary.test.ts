import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFakeSupabase, type FakeSupabaseClient } from '@/test/mocks/supabase';

const { revalidatePath } = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath }));

let supabase: FakeSupabaseClient;
vi.mock('@/lib/action', () => ({
  getAuthedClient: vi.fn(async () => ({ ok: true, supabase, user: { id: 'director-1' } })),
}));

import {
  addGlossaryLink,
  approveGlossaryLink,
  createGlossaryEntry,
  updateGlossaryEntryBody,
} from './clientGlossary';

function firstCall(table: string, method: 'insert' | 'update'): Record<string, unknown> {
  const builder = supabase.__buildersFor(table).find((one) => one[method].mock.calls.length > 0);
  return builder![method].mock.calls[0]![0] as Record<string, unknown>;
}

beforeEach(() => {
  supabase = createFakeSupabase();
  supabase.__setResponse('client_glossary_entries', { data: null, error: null });
  supabase.__setResponse('client_glossary_links', { data: null, error: null });
  revalidatePath.mockClear();
});

describe('createGlossaryEntry', () => {
  const entry = {
    slug: 'hash-rate',
    term: 'Hash rate',
    category: 'bitcoin' as const,
    summary: 'The computing power securing Bitcoin.',
    body: '',
    aliases: 'hash rate, hashrate',
    metricKeys: 'hash_rate',
    relatedSlugs: '',
  };

  it('creates a draft, splitting the comma lists', async () => {
    expect(await createGlossaryEntry(entry)).toEqual({ success: true });

    const row = firstCall('client_glossary_entries', 'insert');
    expect(row.status).toBe('draft');
    expect(row.aliases).toEqual(['hash rate', 'hashrate']);
    expect(row.metric_keys).toEqual(['hash_rate']);
    expect(row.related_slugs).toEqual([]);
  });

  it('refuses a slug the client route could not hold', async () => {
    const result = await createGlossaryEntry({ ...entry, slug: 'Hash Rate' });
    expect(result.error).toMatch(/slug/);
  });
});

describe('updateGlossaryEntryBody', () => {
  it('will not edit a published entry', async () => {
    supabase.__setResponse('client_glossary_entries', {
      data: { id: 'g1', status: 'published' },
      error: null,
    });

    const result = await updateGlossaryEntryBody('g1', 'New words');
    expect(result.error).toMatch(/live/);
  });
});

describe('addGlossaryLink', () => {
  it('adds a link as proposed, never approved', async () => {
    const result = await addGlossaryLink({
      entryId: 'g1',
      kind: 'video',
      title: 'A video',
      url: 'https://www.youtube.com/watch?v=x',
      sourceName: 'A channel on YouTube',
      lengthNote: '',
    });

    expect(result).toEqual({ success: true });
    const row = firstCall('client_glossary_links', 'insert');
    expect(row.status).toBe('proposed');
    expect(row.length_note).toBeNull();
  });

  it('refuses a link that is not https', async () => {
    const result = await addGlossaryLink({
      entryId: 'g1',
      kind: 'article',
      title: 'A page',
      url: 'http://example.com',
      sourceName: 'Example',
      lengthNote: '',
    });
    expect(result.error).toMatch(/https/);
  });
});

describe('approveGlossaryLink', () => {
  it('names the approver and dates the check', async () => {
    expect(await approveGlossaryLink('k1')).toEqual({ success: true });

    const patch = firstCall('client_glossary_links', 'update');
    expect(patch.status).toBe('approved');
    expect(patch.approved_by).toBe('director-1');
    expect(patch.checked_at).toBe(patch.approved_at);
  });

  it('explains the publisher gate in words', async () => {
    supabase.__setResponse('client_glossary_links', {
      data: null,
      error: { message: "client_glossary_links: nist.gov is not on an approved publisher's host" },
    });

    const result = await approveGlossaryLink('k1');
    expect(result.error).toMatch(/Approve the publisher first/);
  });
});
