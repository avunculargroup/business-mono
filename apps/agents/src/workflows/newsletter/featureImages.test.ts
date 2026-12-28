import { describe, it, expect, vi } from 'vitest';

vi.mock('@platform/db', () => ({ supabase: {} }));

const { buildFeatureImageOptions, saveFeatureImageOptions, usableImageUrl, MAX_FEATURE_IMAGE_OPTIONS } = await import(
  './featureImages.js'
);

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';

const story = (id: string, sourceIds: string[], links: string[] = []) => ({
  story_id: id,
  working_title: `Working ${id}`,
  angle: '',
  key_points: [],
  source_ids: sourceIds,
  relevance_score: 8,
  data_completeness: 8,
  needs_research: false,
  rex_rationale: '',
  source_links: links.map((url) => ({ title: url, url })),
});

const rows = [
  { id: A, url: 'https://theblock.co/a', title: 'Strategy buys', image_url: 'https://cdn.theblock.co/a.jpg', source_name: 'The Block' },
  { id: B, url: 'https://smh.com.au/b', title: 'RBA holds', image_url: null, source_name: 'Sydney Morning Herald' },
  { id: C, url: 'https://bitcoinmagazine.com/c', title: 'Treasury firms', image_url: 'https://bitcoinmagazine.com/c.jpg', source_name: 'Bitcoin Magazine' },
];

describe('buildFeatureImageOptions', () => {
  it("lists each story's pictures in issue order, with its final title and publisher", () => {
    const options = buildFeatureImageOptions({
      stories: [story('s1', [A, B]), story('s2', ['content-123', C])],
      researchNotes: [],
      reviewed: [{ story_id: 's1', title: 'Strategy buys again', body: '', word_count: 1 } as never],
      rows,
    });
    expect(options).toEqual([
      { image_url: 'https://cdn.theblock.co/a.jpg', story_id: 's1', story_title: 'Strategy buys again', source_title: 'Strategy buys', source_url: 'https://theblock.co/a', source_name: 'The Block' },
      { image_url: 'https://bitcoinmagazine.com/c.jpg', story_id: 's2', story_title: 'Working s2', source_title: 'Treasury firms', source_url: 'https://bitcoinmagazine.com/c', source_name: 'Bitcoin Magazine' },
    ]);
  });

  it('finds pictures through the pages research read, and lists a picture once', () => {
    const options = buildFeatureImageOptions({
      stories: [story('s1', [A]), story('s2', [])],
      researchNotes: [
        { story_id: 's2', sources: [{ url: 'https://theblock.co/a', title: '', key_excerpt: '', retrieved_at: '' }, { url: 'https://bitcoinmagazine.com/c', title: '', key_excerpt: '', retrieved_at: '' }], research_summary: '', confidence: 'high' },
      ],
      reviewed: [],
      rows,
    });
    expect(options.map((o) => [o.story_id, o.image_url])).toEqual([
      ['s1', 'https://cdn.theblock.co/a.jpg'],
      ['s2', 'https://bitcoinmagazine.com/c.jpg'],
    ]);
  });

  it('stops at the gallery limit', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `${String(i).padStart(8, '0')}-1111-4111-8111-111111111111`, url: `https://x.com/${i}`, title: null, image_url: `https://x.com/${i}.jpg` }));
    const options = buildFeatureImageOptions({ stories: [story('s1', many.map((r) => r.id))], researchNotes: [], reviewed: [], rows: many });
    expect(options).toHaveLength(MAX_FEATURE_IMAGE_OPTIONS);
  });
});

describe('usableImageUrl', () => {
  it('takes https pictures only', () => {
    expect(usableImageUrl('https://cdn.example.com/a.jpg')).toBe('https://cdn.example.com/a.jpg');
    expect(usableImageUrl('http://cdn.example.com/a.jpg')).toBeNull();
    expect(usableImageUrl('https://localhost/a.jpg')).toBeNull();
    expect(usableImageUrl('not a url')).toBeNull();
    expect(usableImageUrl(null)).toBeNull();
  });
});

describe('saveFeatureImageOptions', () => {
  it('reads the news items, then lists the gallery on the run', async () => {
    const writes: unknown[] = [];
    const db = {
      from: (table: string) => {
        if (table === 'news_items') {
          return { select: () => ({ in: (col: string, values: string[]) => Promise.resolve({ data: rows.filter((r) => values.includes(col === 'id' ? r.id : r.url)), error: null }) }) };
        }
        return { update: (v: unknown) => ({ eq: () => { writes.push(v); return Promise.resolve({ error: null }); } }) };
      },
    };
    const options = await saveFeatureImageOptions(db, 'run-1', { stories: [story('s1', [A, 'not-a-uuid'])], researchNotes: [], reviewed: [] });
    expect(options).toHaveLength(1);
    expect(writes).toEqual([{ feature_image_options: options }]);
  });

  it('never throws', async () => {
    const db = { from: () => { throw new Error('down'); } };
    await expect(saveFeatureImageOptions(db, 'run-1', { stories: [story('s1', [A])], researchNotes: [], reviewed: [] })).resolves.toBeNull();
  });
});
