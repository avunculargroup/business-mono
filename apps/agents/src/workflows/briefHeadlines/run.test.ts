import { describe, expect, it, vi } from 'vitest';
import {
  parseSettings,
  runBriefHeadlines,
  type BriefHeadlinesInput,
  type BriefHeadlinesStore,
  type LoadedCandidate,
  type ReviewRow,
} from './run.js';

function item(id: string, overrides: Partial<LoadedCandidate> = {}): LoadedCandidate {
  return {
    id,
    title: `A full headline about story ${id} - Example Wire`,
    url: `https://example.com/${id}`,
    canonical_url: null,
    category: 'macro',
    status: 'new',
    publisher_status: 'approved',
    publisher_name: 'Example Wire',
    ...overrides,
  };
}

function fakeStore(opts: {
  items: LoadedCandidate[];
  topUps?: LoadedCandidate[];
  existing?: string;
}) {
  const reviews: ReviewRow[] = [];
  const store: BriefHeadlinesStore = {
    openEdition: vi.fn(async () =>
      opts.existing
        ? { id: 'edition-1', status: opts.existing, existing: true }
        : { id: 'edition-1', status: 'pending', existing: false },
    ),
    loadCandidates: vi.fn(async (ids: string[]) => opts.items.filter((i) => ids.includes(i.id))),
    loadTopUps: vi.fn(async () => opts.topUps ?? []),
    podcastTitles: vi.fn(async () => new Map([['ep-1', 'A podcast episode title']])),
    insertReviews: vi.fn(async (rows: ReviewRow[]) => {
      reviews.push(...rows);
    }),
    publish: vi.fn(async () => {
      const passed = reviews.filter((r) => r.verdict === 'neutral').length;
      return { status: passed > 0 ? 'published' : 'empty', headlines: passed };
    }),
    logActivity: vi.fn(async () => {}),
  };
  return { store, reviews };
}

function input(overrides: Partial<BriefHeadlinesInput> = {}): BriefHeadlinesInput {
  return {
    editionDate: '2026-12-24',
    windowStart: '2026-12-22T19:20:00Z',
    windowEnd: '2026-12-23T19:20:00Z',
    curated: [
      { kind: 'news', id: 'n1', editor_position: 0 },
      { kind: 'podcast', id: 'ep-1', editor_position: 1 },
      { kind: 'news', id: 'n2', editor_position: 2 },
      { kind: 'news', id: 'n3', editor_position: 3 },
      { kind: 'news', id: 'n4', editor_position: 4 },
    ],
    settings: { enabled: true, review_mode: true, min_items: 3, max_items: 6 },
    ...overrides,
  };
}

const items = [item('n1'), item('n2'), item('n3', { publisher_status: null }), item('n4')];

describe('runBriefHeadlines', () => {
  it('leaves the edition pending for a founder in review mode, and says so', async () => {
    const { store, reviews } = fakeStore({ items });
    const classify = vi.fn(async () => ({
      verdicts: [
        { index: 0, compliance_class: 'neutral', notes: '' },
        { index: 1, compliance_class: 'valuation_adjacent', notes: 'predicts price direction' },
        { index: 2, compliance_class: 'neutral', notes: '' },
      ],
    }));
    const notify = vi.fn(async () => {});

    const result = await runBriefHeadlines(input(), { store, classify, notify });

    expect(result).toMatchObject({ status: 'pending', ready: 2, withheld: 1, dropped: 2 });
    expect(store.publish).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledTimes(1);
    expect(reviews.find((r) => r.episode_id === 'ep-1')).toMatchObject({ eligibility: 'podcast', verdict: 'dropped' });
    expect(reviews.find((r) => r.news_item_id === 'n3')).toMatchObject({ eligibility: 'unvetted_publisher', verdict: 'dropped' });
    expect(reviews.find((r) => r.news_item_id === 'n2')).toMatchObject({ verdict: 'withheld', compliance_class: 'valuation_adjacent' });
    // Titles reach the review cleaned of their source suffix.
    expect(reviews.find((r) => r.news_item_id === 'n1')!.title).toBe('A full headline about story n1');
    expect(store.logActivity).toHaveBeenCalledWith(expect.objectContaining({ status: 'pending', trigger_ref: 'brief-headlines:2026-12-24' }));
  });

  it('publishes straight away with review mode off, and stays quiet when nothing was withheld', async () => {
    const { store } = fakeStore({ items });
    const classify = vi.fn(async () => ({
      verdicts: [0, 1, 2].map((index) => ({ index, compliance_class: 'neutral', notes: '' })),
    }));
    const notify = vi.fn(async () => {});

    const result = await runBriefHeadlines(
      input({ settings: { enabled: true, review_mode: false, min_items: 3, max_items: 6 } }),
      { store, classify, notify },
    );

    expect(result.status).toBe('published');
    expect(store.publish).toHaveBeenCalledWith('edition-1');
    expect(notify).not.toHaveBeenCalled();
  });

  it('never touches an edition subscribers have already seen', async () => {
    const { store } = fakeStore({ items, existing: 'published' });
    const classify = vi.fn();

    const result = await runBriefHeadlines(input(), { store, classify, notify: vi.fn() });

    expect(result.status).toBe('skipped');
    expect(store.insertReviews).not.toHaveBeenCalled();
    expect(classify).not.toHaveBeenCalled();
  });

  it('tops up from approved items when too few curated stories pass', async () => {
    const { store, reviews } = fakeStore({
      items: [item('n1'), item('n3', { publisher_status: null })],
      topUps: [item('t1'), item('t2', { title: 'ad9c4f8d' }), item('t3')],
    });
    const classify = vi.fn(async () => ({
      verdicts: [0, 1, 2].map((index) => ({ index, compliance_class: 'neutral', notes: '' })),
    }));

    await runBriefHeadlines(
      input({ curated: [{ kind: 'news', id: 'n1', editor_position: 0 }, { kind: 'news', id: 'n3', editor_position: 1 }] }),
      { store, classify, notify: vi.fn() },
    );

    const topUps = reviews.filter((r) => r.origin === 'top_up');
    expect(topUps.map((r) => r.news_item_id)).toEqual(['t1', 't3']);
    expect(store.loadTopUps).toHaveBeenCalledWith('2026-12-22T19:20:00Z', ['n1', 'n3'], expect.any(Number));
  });

  it('withholds every title when Lex fails, and still records the edition', async () => {
    const { store, reviews } = fakeStore({ items });
    const classify = vi.fn(async () => {
      throw new Error('model down');
    });

    const result = await runBriefHeadlines(input(), { store, classify, notify: vi.fn() });

    expect(result.withheld).toBe(3);
    expect(reviews.filter((r) => r.eligibility === 'eligible').every((r) => r.verdict === 'withheld')).toBe(true);
  });

  it('publishes a quiet day as empty when nothing is eligible, review mode or not', async () => {
    const { store } = fakeStore({ items: [item('n3', { publisher_status: null })] });
    const classify = vi.fn();

    const result = await runBriefHeadlines(
      input({ curated: [{ kind: 'news', id: 'n3', editor_position: 0 }] }),
      { store, classify, notify: vi.fn() },
    );

    expect(classify).not.toHaveBeenCalled();
    expect(result.status).toBe('empty');
  });

  it('sends no more than max_items to Lex', async () => {
    const many = Array.from({ length: 8 }, (_, i) => item(`m${i}`));
    const { store, reviews } = fakeStore({ items: many });
    const classify = vi.fn(async () => ({ verdicts: [] }));

    await runBriefHeadlines(
      input({
        curated: many.map((m, i) => ({ kind: 'news' as const, id: m.id, editor_position: i })),
        settings: { enabled: true, review_mode: true, min_items: 3, max_items: 6 },
      }),
      { store, classify, notify: vi.fn() },
    );

    expect(reviews.filter((r) => r.compliance_notes === 'Over the edition limit')).toHaveLength(2);
  });
});

describe('parseSettings', () => {
  it('is off unless enabled is true', () => {
    expect(parseSettings(undefined)).toBeNull();
    expect(parseSettings({ enabled: false })).toBeNull();
  });

  it('keeps review mode on unless switched off explicitly', () => {
    expect(parseSettings({ enabled: true })?.review_mode).toBe(true);
    expect(parseSettings({ enabled: true, review_mode: false })?.review_mode).toBe(false);
  });

  it('caps the item counts at six', () => {
    expect(parseSettings({ enabled: true, max_items: 20 })?.max_items).toBe(6);
  });
});
