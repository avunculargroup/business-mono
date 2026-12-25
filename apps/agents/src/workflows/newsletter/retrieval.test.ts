import { describe, it, expect } from 'vitest';
import type { ContentVectorSearchResult, NewsVectorSearchResult } from '@platform/db';
import {
  recencyScore,
  scoreAndRank,
  contentHitToRankable,
  newsHitToRankable,
  TIME_RANGE_DAYS,
  NEWSLETTER_RETRIEVAL_THRESHOLD,
  excludeRecentlyUsed,
  attachSourceLinks,
  isReadingLink,
  furtherReadingByStory,
  type RankableHit,
} from './retrieval.js';
import type { RetrievedItem, StoryCandidate } from './schemas.js';

const NOW = new Date('2026-05-31T00:00:00Z').getTime();

describe('NEWSLETTER_RETRIEVAL_THRESHOLD', () => {
  // Regression guard: text-embedding-3-small cosines for a short seed query run
  // low (~0.2–0.4), so the ideation floor must stay well under the 0.5 that
  // previously starved the pool and produced "no relevant stories".
  it('stays a low ideation floor, not the old 0.5', () => {
    expect(NEWSLETTER_RETRIEVAL_THRESHOLD).toBeLessThan(0.5);
    expect(NEWSLETTER_RETRIEVAL_THRESHOLD).toBeGreaterThan(0);
  });
});

describe('recencyScore', () => {
  it('returns 1 for an item created now', () => {
    expect(recencyScore(new Date(NOW).toISOString(), 30, NOW)).toBeCloseTo(1);
  });

  it('returns ~0 at the window edge', () => {
    const edge = new Date(NOW - 30 * 24 * 60 * 60 * 1000).toISOString();
    expect(recencyScore(edge, 30, NOW)).toBeCloseTo(0);
  });

  it('clamps items older than the window to 0', () => {
    const old = new Date(NOW - 90 * 24 * 60 * 60 * 1000).toISOString();
    expect(recencyScore(old, 30, NOW)).toBe(0);
  });

  it('returns neutral 0.5 for missing or invalid dates', () => {
    expect(recencyScore(null, 30, NOW)).toBe(0.5);
    expect(recencyScore('not-a-date', 30, NOW)).toBe(0.5);
  });
});

describe('scoreAndRank', () => {
  const hit = (
    id: string,
    similarity: number,
    ageDays: number,
    source: RankableHit['source_table'] = 'content_items',
  ): RankableHit => ({
    id,
    source_table: source,
    title: id,
    summary: null,
    body_excerpt: null,
    url: null,
    created_at: new Date(NOW - ageDays * 24 * 60 * 60 * 1000).toISOString(),
    similarity,
  });

  it('lets a recent slightly-weaker match beat an old near-perfect one', () => {
    const hits = [hit('old', 0.95, 30), hit('fresh', 0.8, 0)];
    const ranked = scoreAndRank(hits, 'month', NOW);
    expect(ranked[0]?.id).toBe('fresh');
  });

  it('attaches composite scores sorted descending', () => {
    const ranked = scoreAndRank([hit('a', 0.9, 0), hit('b', 0.5, 15)], 'month', NOW);
    expect(ranked[0]!.composite_score).toBeGreaterThanOrEqual(ranked[1]!.composite_score);
  });

  it('ranks news above internal content when similarity and recency tie', () => {
    // News is the newsletter's primary source — equal-strength items should
    // surface the news one first.
    const ranked = scoreAndRank(
      [hit('internal', 0.8, 0, 'content_items'), hit('news', 0.8, 0, 'news_items')],
      'month',
      NOW,
    );
    expect(ranked[0]?.id).toBe('news');
    expect(ranked[0]!.composite_score).toBeGreaterThan(ranked[1]!.composite_score);
  });

  it('maps time ranges to lookback windows', () => {
    expect(TIME_RANGE_DAYS).toEqual({ week: 7, fortnight: 14, month: 30 });
  });
});

describe('hit normalisation', () => {
  it('maps a content search hit, carrying source_table and a null url', () => {
    const content: ContentVectorSearchResult = {
      source_id: 'c1',
      source_table: 'interactions',
      title: 'Call with client',
      summary: 'summary',
      body_excerpt: 'excerpt',
      created_at: '2026-05-30T00:00:00Z',
      similarity: 0.7,
    };
    expect(contentHitToRankable(content)).toEqual({
      id: 'c1',
      source_table: 'interactions',
      title: 'Call with client',
      summary: 'summary',
      body_excerpt: 'excerpt',
      url: null,
      created_at: '2026-05-30T00:00:00Z',
      similarity: 0.7,
    });
  });

  it('maps a news hit, using published_at for recency and keeping the url', () => {
    const news: NewsVectorSearchResult = {
      id: 'n1',
      title: 'BTC headline',
      summary: 'news summary',
      category: 'regulatory',
      published_at: '2026-06-01T00:00:00Z',
      url: 'https://example.com/article',
      similarity: 0.82,
    };
    expect(newsHitToRankable(news)).toEqual({
      id: 'n1',
      source_table: 'news_items',
      title: 'BTC headline',
      summary: 'news summary',
      body_excerpt: 'news summary',
      url: 'https://example.com/article',
      created_at: '2026-06-01T00:00:00Z',
      similarity: 0.82,
    });
  });
});

function item(id: string, url: string | null, title: string | null = `Item ${id}`): RetrievedItem {
  return {
    id,
    source_table: url ? 'news_items' : 'content_items',
    title,
    summary: null,
    body_excerpt: null,
    url,
    similarity_score: 0.5,
    recency_score: 0.5,
    composite_score: 0.5,
    created_at: null,
  };
}

function cand(id: string, sourceIds: string[]): StoryCandidate {
  return {
    story_id: id,
    working_title: id,
    angle: '',
    key_points: [],
    source_ids: sourceIds,
    relevance_score: 7,
    data_completeness: 7,
    needs_research: false,
    rex_rationale: '',
  };
}

describe('excludeRecentlyUsed', () => {
  it('drops news whose link ran in a recent issue and keeps the rest', () => {
    const pool = [item('a', 'https://news.example/a'), item('b', 'https://news.example/b'), item('c', null)];
    const issue = '## Old story\n\nFurther reading: [A](https://news.example/a)';

    expect(excludeRecentlyUsed(pool, [issue]).map((i) => i.id)).toEqual(['b', 'c']);
  });

  it('keeps the whole pool when there are no recent issues', () => {
    const pool = [item('a', 'https://news.example/a')];
    expect(excludeRecentlyUsed(pool, [])).toEqual(pool);
  });
});

describe('attachSourceLinks', () => {
  const pool = [
    item('a', 'https://news.example/a', 'Strategy buys more'),
    item('b', 'https://www.other.example/b', null),
    item('c', 'https://news.example/c'),
    item('d', null),
  ];

  it('links each story to the news it cites, at most two, skipping internal items', () => {
    const [out] = attachSourceLinks([cand('s1', ['d', 'a', 'b', 'c'])], pool);

    expect(out!.source_links).toEqual([
      { title: 'Strategy buys more', url: 'https://news.example/a' },
      { title: 'other.example', url: 'https://www.other.example/b' },
    ]);
  });

  it('ignores links Rex supplied and ids that are not in the pool', () => {
    const rexOutput = { ...cand('s1', ['zzz']), source_links: [{ title: 'Made up', url: 'https://fake.example' }] };
    const [out] = attachSourceLinks([rexOutput], pool);

    expect(out!.source_links).toEqual([]);
  });
});

describe('isReadingLink', () => {
  it('keeps an ordinary article link', () => {
    expect(isReadingLink('https://www.allens.com.au/insights-news/insights/2026/12/bill')).toBe(true);
  });

  it('drops social posts, subdomains included', () => {
    expect(isReadingLink('https://instagram.com/p/abc')).toBe(false);
    expect(isReadingLink('https://www.facebook.com/btcmarkets/posts/1')).toBe(false);
    expect(isReadingLink('https://au.linkedin.com/pulse/post')).toBe(false);
    expect(isReadingLink('https://x.com/someone/status/1')).toBe(false);
  });

  it('drops an email click-tracking link, which carries the subscriber', () => {
    expect(isReadingLink('https://email-st.seekingalpha.com/click/47140166.938274/aHR0cHM6Ly9zZWVraW5nYWxwaGEuY29t/abc')).toBe(false);
  });

  it('drops a link it cannot parse', () => {
    expect(isReadingLink('not a url')).toBe(false);
  });
});

describe('attachSourceLinks reading-link filter', () => {
  it('skips social and tracking links and fills the slot with the next good one', () => {
    const pool = [
      item('s', 'https://instagram.com/p/abc', 'Post'),
      item('t', 'https://email-st.seekingalpha.com/click/1.2/aHR0cHM6Ly9zZWVraW5nYWxwaGEuY29t/x', 'Tracked'),
      item('g', 'https://news.example/g', 'Good'),
    ];
    const [out] = attachSourceLinks([cand('s1', ['s', 't', 'g'])], pool);
    expect(out!.source_links).toEqual([{ title: 'Good', url: 'https://news.example/g' }]);
  });
});

describe('furtherReadingByStory', () => {
  const story = (id: string, urls: string[]) =>
    ({ story_id: id, source_links: urls.map((url) => ({ title: url, url })) }) as unknown as StoryCandidate;

  it('keeps a link only under the first story that cites it', () => {
    const strategy = 'https://www.theblock.co/strategy-buys';
    const links = furtherReadingByStory([
      story('s1', ['https://legal500.com/wrap']),
      story('s2', [strategy, 'https://invezz.com/strategy-loss']),
      story('s3', [strategy]),
      story('s4', ['https://www.theblock.co/attention']),
      story('s5', [strategy]),
    ]);
    expect(links.s2.map((l) => l.url)).toEqual([strategy, 'https://invezz.com/strategy-loss']);
    expect(links.s3).toEqual([]);
    expect(links.s4.map((l) => l.url)).toEqual(['https://www.theblock.co/attention']);
    expect(links.s5).toEqual([]);
  });

  it('keeps a story\'s own links when only one of them was used earlier', () => {
    const links = furtherReadingByStory([story('a', ['https://x.com.au/1']), story('b', ['https://x.com.au/1', 'https://y.com.au/2'])]);
    expect(links.b.map((l) => l.url)).toEqual(['https://y.com.au/2']);
  });

  it('gives a story with no links an empty list', () => {
    expect(furtherReadingByStory([story('a', [])]).a).toEqual([]);
  });
});
