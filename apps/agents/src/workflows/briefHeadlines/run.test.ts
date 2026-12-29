import { describe, expect, it, vi } from 'vitest';
import {
  parseSettings,
  runBriefHeadlines,
  type BriefHeadlinesInput,
  type BriefHeadlinesStore,
  type LoadedCandidate,
  type ReviewRow,
  type VetNotice,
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
    settings: { enabled: true, review_mode: true, min_items: 3, max_items: 6, vet_notify_ids: [] },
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

    expect(result).toMatchObject({ status: 'pending', ready: 2, withheld: 1, dropped: 1 });
    expect(store.publish).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledTimes(1);
    expect(reviews.find((r) => r.episode_id === 'ep-1')).toMatchObject({ eligibility: 'podcast', verdict: 'dropped' });
    // An unvetted site's story waits for a founder, with its site named.
    expect(reviews.find((r) => r.news_item_id === 'n3')).toMatchObject({
      eligibility: 'unvetted_publisher',
      verdict: 'withheld',
      site_host: 'example.com',
    });
    expect(reviews.find((r) => r.news_item_id === 'n2')).toMatchObject({ verdict: 'withheld', compliance_class: 'valuation_adjacent' });
    // Titles reach the review cleaned of their source suffix.
    expect(reviews.find((r) => r.news_item_id === 'n1')!.title).toBe('A full headline about story n1');
    expect(store.logActivity).toHaveBeenCalledWith(expect.objectContaining({ status: 'pending', trigger_ref: 'brief-headlines:2026-12-24' }));
  });

  it('publishes straight away with review mode off, and stays quiet when nothing was withheld', async () => {
    const { store } = fakeStore({ items: [item('n1'), item('n2'), item('n4')] });
    const classify = vi.fn(async () => ({
      verdicts: [0, 1, 2].map((index) => ({ index, compliance_class: 'neutral', notes: '' })),
    }));
    const notify = vi.fn(async () => {});

    const result = await runBriefHeadlines(
      input({ settings: { enabled: true, review_mode: false, min_items: 3, max_items: 6, vet_notify_ids: [] } }),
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
    const { store } = fakeStore({ items: [item('n3', { title: 'ad9c4f8d' })] });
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
        settings: { enabled: true, review_mode: true, min_items: 3, max_items: 6, vet_notify_ids: [] },
      }),
      { store, classify, notify: vi.fn() },
    );

    expect(reviews.filter((r) => r.compliance_notes === 'Over the edition limit')).toHaveLength(2);
  });
});

describe('the sites-to-vet email', () => {
  const founder = '2fcaea14-6d37-4def-b56d-467d61c92f36';

  it('names each unvetted site once, with the stories it kept out', async () => {
    const { store } = fakeStore({
      items: [
        item('n1'),
        item('u1', { publisher_status: null, url: 'https://www.imf.org/a' }),
        item('u2', { publisher_status: null, url: 'https://imf.org/b' }),
        item('u3', { publisher_status: null, url: 'https://brookings.edu/c' }),
      ],
    });
    const classify = vi.fn(async () => ({ verdicts: [{ index: 0, compliance_class: 'neutral', notes: '' }] }));
    const notifyVet = vi.fn(async () => {});

    await runBriefHeadlines(
      input({
        curated: ['n1', 'u1', 'u2', 'u3'].map((id, i) => ({ kind: 'news' as const, id, editor_position: i })),
        settings: { enabled: true, review_mode: true, min_items: 1, max_items: 6, vet_notify_ids: [founder] },
      }),
      { store, classify, notify: vi.fn(), notifyVet },
    );

    expect(notifyVet).toHaveBeenCalledTimes(1);
    expect(notifyVet).toHaveBeenCalledWith(
      {
        editionDate: '2026-12-24',
        sites: [
          { host: 'brookings.edu', platform: false, suggestion: null, titles: ['A full headline about story u3'] },
          { host: 'imf.org', platform: false, suggestion: null, titles: ['A full headline about story u1', 'A full headline about story u2'] },
        ],
      },
      [founder],
    );
  });

  it("passes on Lex's view of a new site, and asks nothing about a platform", async () => {
    const { store, reviews } = fakeStore({
      items: [
        item('n1'),
        item('s1', { publisher_status: null, url: 'https://imf.org/a' }),
        item('p1', { publisher_status: 'platform', publisher_name: 'LinkedIn', url: 'https://www.linkedin.com/posts/x' }),
      ],
    });
    const classify = vi.fn(async (prompt: string) => {
      expect(prompt).toContain('(imf.org) [new site]');
      expect(prompt).toContain('(linkedin.com) [new site, a platform anyone can post on]');
      return {
        verdicts: [
          { index: 0, compliance_class: 'neutral', notes: '' },
          { index: 1, compliance_class: 'neutral', notes: '', site_suggestion: 'approve', site_name: 'IMF', site_reason: 'The IMF.' },
          { index: 2, compliance_class: 'neutral', notes: '', site_suggestion: 'approve' },
        ],
      };
    });
    const notifyVet = vi.fn(async (_notice: VetNotice, _ids: string[]) => {});

    await runBriefHeadlines(
      input({
        curated: ['n1', 's1', 'p1'].map((id, i) => ({ kind: 'news' as const, id, editor_position: i })),
        settings: { enabled: true, review_mode: true, min_items: 1, max_items: 6, vet_notify_ids: [founder] },
      }),
      { store, classify, notify: vi.fn(), notifyVet },
    );

    expect(reviews.find((r) => r.news_item_id === 's1')).toMatchObject({
      verdict: 'withheld',
      site_host: 'imf.org',
      site_suggestion: 'approve',
      site_name: 'IMF',
      site_reason: 'The IMF.',
    });
    expect(reviews.find((r) => r.news_item_id === 'p1')).toMatchObject({
      verdict: 'withheld',
      site_host: 'linkedin.com',
      site_suggestion: null,
      site_name: 'LinkedIn',
    });
    expect(notifyVet.mock.calls[0]![0].sites.map((s) => [s.host, s.platform])).toEqual([
      ['imf.org', false],
      ['linkedin.com', true],
    ]);
  });

  it('sends nothing when every site is vetted, or nobody is named', async () => {
    const notifyVet = vi.fn(async () => {});
    const classify = vi.fn(async () => ({ verdicts: [] }));

    await runBriefHeadlines(input({ settings: { ...input().settings, vet_notify_ids: [founder] } }), {
      store: fakeStore({ items: [item('n1'), item('n2'), item('n4')] }).store,
      classify,
      notify: vi.fn(),
      notifyVet,
    });
    await runBriefHeadlines(input(), { store: fakeStore({ items }).store, classify, notify: vi.fn(), notifyVet });

    expect(notifyVet).not.toHaveBeenCalled();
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

  it('keeps only well-formed team member ids for the vetting email', () => {
    const id = '2fcaea14-6d37-4def-b56d-467d61c92f36';
    expect(parseSettings({ enabled: true, vet_notify_ids: [id, 'chris', 7] })?.vet_notify_ids).toEqual([id]);
    expect(parseSettings({ enabled: true })?.vet_notify_ids).toEqual([]);
  });

  it('caps the item counts at six', () => {
    expect(parseSettings({ enabled: true, max_items: 20 })?.max_items).toBe(6);
  });
});

describe('the quote of the day', () => {
  const body =
    'Jane Citizen, chief financial officer at Example Holdings, spoke on Tuesday. "Our board asked who holds the keys before it asked anything else," Citizen said.';
  const neutral = vi.fn(async () => ({
    verdicts: [0, 1, 2].map((index) => ({ index, compliance_class: 'neutral', notes: '' })),
  }));
  const judge = (overrides: Record<string, unknown> = {}) =>
    vi.fn(async () => ({
      verdicts: [
        {
          index: 0,
          compliance_class: 'neutral',
          person_speaking: true,
          speaker_name: 'Jane Citizen',
          speaker_role: 'CFO, Example Holdings',
          stands_alone: true,
          notes: '',
          ...overrides,
        },
      ],
      pick: 0,
    }));
  const withQuotes = () => {
    const fake = fakeStore({ items: [item('n1'), item('n2'), item('n4')] });
    const candidates: unknown[] = [];
    fake.store.loadQuoteStories = vi.fn(async (ids: string[]) =>
      ids.includes('n1') ? [{ newsItemId: 'n1', title: 'Stored title', publisher: 'Example Wire', body }] : [],
    );
    fake.store.insertQuoteCandidates = vi.fn(async (rows) => {
      candidates.push(...rows);
    });
    return { ...fake, candidates };
  };

  it('records the chosen quote, word for word, and names it in the team email', async () => {
    const { store, candidates } = withQuotes();
    const notify = vi.fn(async () => {});

    await runBriefHeadlines(input(), { store, classify: neutral, notify, judgeQuotes: judge() });

    expect(store.loadQuoteStories).toHaveBeenCalledWith(['n1', 'n2', 'n4']);
    expect(candidates).toEqual([
      expect.objectContaining({
        edition_id: 'edition-1',
        news_item_id: 'n1',
        quote_text: 'Our board asked who holds the keys before it asked anything else.',
        speaker_name: 'Jane Citizen',
        verdict: 'chosen',
      }),
    ]);
    expect(store.logActivity).toHaveBeenCalledWith(
      expect.objectContaining({ notes: '3 ready, 0 withheld, 1 dropped, with a quote of the day.' }),
    );
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        quote: {
          text: 'Our board asked who holds the keys before it asked anything else.',
          speaker: 'Jane Citizen',
          title: 'A full headline about story n1',
        },
      }),
    );
  });

  it('keeps a withheld line out, and the edition goes on without a quote', async () => {
    const { store, candidates } = withQuotes();
    const notify = vi.fn(async () => {});

    const result = await runBriefHeadlines(input(), {
      store,
      classify: neutral,
      notify,
      judgeQuotes: judge({ compliance_class: 'valuation_adjacent', notes: 'a price call' }),
    });

    expect(result.status).toBe('pending');
    expect(candidates).toEqual([expect.objectContaining({ verdict: 'withheld' })]);
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ quote: null }));
  });

  it('never costs the edition when the quote step fails', async () => {
    const { store } = withQuotes();
    store.insertQuoteCandidates = vi.fn(async () => {
      throw new Error('database down');
    });

    const result = await runBriefHeadlines(input(), {
      store,
      classify: neutral,
      notify: vi.fn(async () => {}),
      judgeQuotes: judge(),
    });

    expect(result).toMatchObject({ status: 'pending', ready: 3 });
  });

  it('looks for no quote when the setting is off', async () => {
    const { store } = withQuotes();
    const judgeQuotes = judge();

    await runBriefHeadlines(
      input({ settings: { enabled: true, review_mode: true, min_items: 3, max_items: 6, vet_notify_ids: [], quote_of_the_day: false } }),
      { store, classify: neutral, notify: vi.fn(async () => {}), judgeQuotes },
    );

    expect(store.loadQuoteStories).not.toHaveBeenCalled();
    expect(judgeQuotes).not.toHaveBeenCalled();
  });

  it('is on unless switched off', () => {
    expect(parseSettings({ enabled: true })?.quote_of_the_day).toBe(true);
    expect(parseSettings({ enabled: true, quote_of_the_day: false })?.quote_of_the_day).toBe(false);
  });

  it('keeps only the editor\'s picks, unchecked, when the model is out of credit', async () => {
    const { store, reviews } = fakeStore({ items, topUps: [item('t1'), item('t2')] });
    const classify = vi.fn(async () => {
      throw Object.assign(new Error('This request requires more credits, or fewer max_tokens.'), { statusCode: 402 });
    });
    const notify = vi.fn(async () => {});
    const notifyVet = vi.fn(async () => {});

    const result = await runBriefHeadlines(
      input({ settings: { enabled: true, review_mode: false, min_items: 5, max_items: 6, vet_notify_ids: ['00000000-0000-4000-8000-000000000001'] } }),
      { store, classify, notify, notifyVet },
    );

    expect(result).toMatchObject({ status: 'pending', ready: 0, noCredit: true });
    // Review mode is off, but the edition still waits so Lex can run again.
    expect(store.publish).not.toHaveBeenCalled();

    const byId = (id: string) => reviews.find((r) => r.news_item_id === id)!;
    for (const id of ['n1', 'n2', 'n4']) {
      expect(byId(id)).toMatchObject({ verdict: 'withheld', compliance_notes: 'Not checked: the model ran out of credit' });
    }
    for (const id of ['t1', 't2', 'n3']) {
      expect(byId(id)).toMatchObject({ verdict: 'dropped', compliance_notes: 'Left out: no model credit to check it' });
    }
    expect(notifyVet).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ noCredit: true, toVet: [] }));
    expect(store.logActivity).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'Brief headlines for 2026-12-24: not checked, the model ran out of credit' }),
    );
  });

  it('treats any other Lex failure as before: every title withheld, nothing marked', async () => {
    const { store, reviews } = fakeStore({ items });
    const classify = vi.fn(async () => {
      throw new Error('socket hang up');
    });

    const result = await runBriefHeadlines(input(), { store, classify, notify: vi.fn(async () => {}) });

    expect(result.noCredit).toBeUndefined();
    expect(reviews.filter((r) => r.compliance_notes === 'Classification unavailable').length).toBeGreaterThan(0);
  });
});
