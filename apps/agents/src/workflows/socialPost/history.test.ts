import { describe, it, expect } from 'vitest';
import {
  toRecentPosts,
  extractOpeningLines,
  buildRepetitionBlock,
  recentForms,
  blockedForm,
  isRecentlyCovered,
  repeatedPhrases,
  type RecentPost,
} from './history.js';

function post(overrides: Partial<RecentPost>): RecentPost {
  return {
    title: null,
    body: null,
    is_thread: false,
    post_form: null,
    created_at: '2026-07-10T00:00:00Z',
    news_item_id: null,
    ...overrides,
  };
}

describe('toRecentPosts', () => {
  it('returns [] for null / non-array input', () => {
    expect(toRecentPosts(null)).toEqual([]);
    expect(toRecentPosts(undefined)).toEqual([]);
    expect(toRecentPosts({ id: 'x' })).toEqual([]);
  });

  it('maps rows tolerating missing fields', () => {
    const rows = [{ title: 'T', body: 'B', is_thread: 1, post_form: 'teach', created_at: 'c', news_item_id: 'n1' }, {}];
    const out = toRecentPosts(rows);
    expect(out[0]).toEqual({ title: 'T', body: 'B', is_thread: true, post_form: 'teach', created_at: 'c', news_item_id: 'n1' });
    expect(out[1]).toEqual({ title: null, body: null, is_thread: false, post_form: null, created_at: '', news_item_id: null });
  });
});

describe('extractOpeningLines', () => {
  it('takes the first non-empty body line, collapsed and trimmed', () => {
    const out = extractOpeningLines([post({ body: '  The RBA held rates today.\nMore below.' })]);
    expect(out).toEqual(['The RBA held rates today.']);
  });

  it('uses the thread lead in body for a thread, and falls back to title when body is empty', () => {
    const out = extractOpeningLines([
      post({ is_thread: true, body: 'A quick thread on custody.' }),
      post({ body: '   ', title: 'Only the title' }),
    ]);
    expect(out).toEqual(['A quick thread on custody.', 'Only the title']);
  });

  it('dedupes case-insensitively and caps to max', () => {
    const posts = [
      post({ body: 'Same opener.' }),
      post({ body: 'same OPENER.' }),
      post({ body: 'Different one.' }),
    ];
    expect(extractOpeningLines(posts)).toEqual(['Same opener.', 'Different one.']);
    expect(extractOpeningLines(posts, 1)).toEqual(['Same opener.']);
  });

  it('skips posts with no usable opener', () => {
    expect(extractOpeningLines([post({ body: null, title: null })])).toEqual([]);
  });
});

describe('buildRepetitionBlock', () => {
  it('is empty when there are no openings', () => {
    expect(buildRepetitionBlock([])).toBe('');
  });

  it('lists the openers and tells Charlie not to reuse them', () => {
    const block = buildRepetitionBlock(['The RBA held rates.', 'Custody matters.']);
    expect(block).toContain('Do not repeat yourself');
    expect(block).toContain('- The RBA held rates.');
    expect(block).toContain('- Custody matters.');
  });

  it('lists phrases to avoid, with or without openers', () => {
    const block = buildRepetitionBlock([], ['measuring stick']);
    expect(block).toContain('Do not repeat yourself');
    expect(block).toContain('- measuring stick');
    expect(block).not.toContain('opened posts');
  });
});

describe('blockedForm', () => {
  it('blocks the form used on each of the last two posts', () => {
    const posts = [post({ post_form: 'contrarian_take' }), post({ post_form: 'contrarian_take' }), post({ post_form: 'teach' })];
    expect(blockedForm(posts)).toBe('contrarian_take');
  });

  it('blocks nothing when recent forms vary, are unknown, or are too few', () => {
    expect(blockedForm([post({ post_form: 'teach' }), post({ post_form: 'small_note' })])).toBeNull();
    expect(blockedForm([post({ post_form: 'not_a_form' }), post({ post_form: 'not_a_form' })])).toBeNull();
    expect(blockedForm([post({ post_form: 'teach' })])).toBeNull();
  });
});

describe('isRecentlyCovered', () => {
  // Real tag sets from three outlets' takes on the RBA gold sale (Dec 2026).
  const reuters = {
    id: 'n-15',
    title: 'Australia’s central bank pares gold reserves',
    topic_tags: ['central-bank', 'gold-reserves', 'reserve-bank-of-australia', 'rba-gold-sales', 'central-bank-reserves'],
  };
  const macroBusiness = {
    id: 'n-17',
    topic_tags: ['rba', 'gold-reserves', 'central-bank', 'rba-gold-sale', 'foreign-exchange'],
  };

  it('treats the same news item as covered', () => {
    expect(isRecentlyCovered({ id: 'n-15', topic_tags: [] }, [reuters])).toBe(true);
  });

  it('treats a different outlet on the same subject as covered, folding tag spellings', () => {
    expect(isRecentlyCovered(macroBusiness, [reuters])).toBe(true);
  });

  it('lets a story through that only shares broad tags', () => {
    const rbaHold = { id: 'n-8', topic_tags: ['rba', 'rba-policy', 'inflation', 'interest-rates'] };
    const nab = { id: 'n-13', title: 'Is Australia already in recession?', topic_tags: ['rba', 'rba-policy', 'gdp', 'recession'] };
    expect(isRecentlyCovered(rbaHold, [nab])).toBe(false);
  });
});

describe('repeatedPhrases', () => {
  const posts = [
    post({ news_item_id: 'a', body: 'Rates held. The measuring stick keeps shrinking.' }),
    post({ news_item_id: 'b', body: 'Debt is up again. Time to rethink the measuring stick.' }),
    post({ news_item_id: 'c', body: 'NAB called the business survey a disaster.' }),
    post({ news_item_id: 'c', body: 'The business survey came in weak.' }),
  ];

  it('returns phrases used across different stories, not one story posted twice', () => {
    expect(repeatedPhrases(posts, 'ETF flows turn positive')).toEqual(['measuring stick']);
  });

  it('leaves out a phrase that today’s story itself uses', () => {
    expect(repeatedPhrases(posts, 'Why the measuring stick matters')).toEqual([]);
  });

  it('does not join words across a number', () => {
    const numbered = [
      post({ news_item_id: 'a', body: 'Fallen 9 of the last 16 quarters.' }),
      post({ news_item_id: 'b', body: 'Down in 3 of the last 4 quarters.' }),
    ];
    expect(repeatedPhrases(numbered, 'x')).toEqual([]);
  });
});

describe('recentForms', () => {
  it('returns known forms most-recent-first, unique, capped', () => {
    const posts = [
      post({ post_form: 'teach' }),
      post({ post_form: 'teach' }),
      post({ post_form: 'numbers_first' }),
      post({ post_form: 'share_with_context' }),
    ];
    expect(recentForms(posts)).toEqual(['teach', 'numbers_first', 'share_with_context']);
    expect(recentForms(posts, 2)).toEqual(['teach', 'numbers_first']);
  });

  it('ignores null and unknown post_form values', () => {
    const posts = [post({ post_form: null }), post({ post_form: 'not_a_form' }), post({ post_form: 'small_note' })];
    expect(recentForms(posts)).toEqual(['small_note']);
  });
});
