import { describe, it, expect } from 'vitest';
import {
  countWords,
  dropRepeatedHeading,
  resolvePlaceholders,
  overLengthStoryIds,
  assembleNewsletter,
  furtherReading,
} from './assembly.js';
import type { ReviewedStory } from './schemas.js';

function story(id: string, words: number): ReviewedStory {
  return {
    story_id: id,
    title: `Story ${id}`,
    body: Array.from({ length: words }, (_, i) => `word${i}`).join(' '),
    word_count: words,
    review: {
      story_id: id,
      scores: {
        voice_match: 8,
        audience_fit: 8,
        bitcoin_accuracy: 9,
        clarity: 8,
        evidence_quality: 7,
        length_discipline: 8,
      },
      overall_score: 8,
      passes_gate: true,
      critique: '',
      editor_note: '',
    },
  };
}

describe('countWords', () => {
  it('counts whitespace-delimited words and ignores markdown markers', () => {
    expect(countWords('## A confident **headline** here')).toBe(4);
  });
  it('returns 0 for empty', () => {
    expect(countWords('   ')).toBe(0);
  });
});

describe('resolvePlaceholders', () => {
  const vars = {
    abn: '12 345 678 901',
    public_website: 'bts.example',
    legal_name: 'BTS Pty Ltd',
  };

  it('resolves known keys', () => {
    expect(resolvePlaceholders('ABN {{abn}}', vars)).toBe('ABN 12 345 678 901');
  });
  it('supports spec aliases', () => {
    expect(resolvePlaceholders('{{bts_abn}} / {{website}}', vars)).toBe(
      '12 345 678 901 / bts.example',
    );
  });
  it('strips unknown placeholders rather than leaking braces', () => {
    expect(resolvePlaceholders('x {{missing}} y', vars)).toBe('x  y');
  });
});

describe('overLengthStoryIds', () => {
  it('flags stories more than 30% over target', () => {
    const stories = [story('a', 250), story('b', 326), story('c', 320)];
    expect(overLengthStoryIds(stories, 250)).toEqual(['b']);
  });
});

describe('assembleNewsletter', () => {
  it('produces a structured newsletter with intro, stories, outro and footer', () => {
    const md = assembleNewsletter({
      title: 'BTS Newsletter — May 2026',
      date: new Date('2026-05-31T00:00:00Z'),
      intro: 'Welcome.',
      outro: 'Until next time.',
      stories: [story('a', 10), story('b', 10)],
      // trading_name, abn and public_website come from company_profile; tagline
      // is still a company_records value. fetchCompanyVars merges the two.
      company: {
        trading_name: 'BTS',
        abn: '123',
        public_website: 'bts.example',
        tagline: 'Sound money.',
      },
    });
    expect(md).toContain('# BTS Newsletter — May 2026');
    // The intro opens the issue with no heading (28 Dec 2026).
    expect(md).not.toContain('From the team');
    expect(md).toContain('## Story a');
    expect(md).toContain('## Story b');
    expect(md).toContain("That's it for this issue");
    expect(md).toContain('ABN 123 | bts.example');
    expect(md).toContain('*Sound money.*');
    // No unresolved placeholders.
    expect(md).not.toMatch(/\{\{.*\}\}/);
  });
});

describe('furtherReading', () => {
  it('lists the links, dropping non-http ones and brackets in titles', () => {
    expect(
      furtherReading([
        { title: 'A [b]', url: 'https://x.example/a' },
        { title: 'Bad', url: 'javascript:alert(1)' },
      ]),
    ).toBe('Further reading: [A b](https://x.example/a)');
  });

  it('is empty when a story has no links', () => {
    expect(furtherReading([])).toBe('');
    expect(furtherReading(undefined)).toBe('');
  });
});

describe('assembleNewsletter — publication', () => {
  it('adds Further reading under each story and uses the publication tagline', () => {
    const md = assembleNewsletter({
      title: 'The Treasury Note — 4 January 2027',
      date: new Date('2027-01-04T00:00:00Z'),
      intro: 'Welcome.',
      outro: 'Until next week.',
      stories: [story('a', 10), story('b', 10)],
      company: { trading_name: 'BTS', tagline: 'Sound money.' },
      links: { a: [{ title: 'Source A', url: 'https://x.example/a' }] },
      tagline: 'Bitcoin for Australian balance sheets',
    });

    expect(md).toContain('# The Treasury Note — 4 January 2027');
    expect(md).toContain('Further reading: [Source A](https://x.example/a)');
    expect(md).toContain('*Bitcoin for Australian balance sheets*');
    expect(md).not.toContain('Sound money.');
    // Story b has no links, so no empty Further reading line.
    expect(md.match(/Further reading:/g)).toHaveLength(1);
  });
});

describe('dropRepeatedHeading', () => {
  it('drops a first line that repeats the heading, bold or with a dash', () => {
    expect(dropRepeatedHeading('**From the team**\n\nThe news this week.', 'From the team')).toBe('The news this week.');
    expect(dropRepeatedHeading('From the team —\n\nThere is a habit.', 'From the team')).toBe('There is a habit.');
    expect(dropRepeatedHeading('**Custody gets rules**\n\nBody.', 'Custody gets rules')).toBe('Body.');
  });

  it('keeps a first line that only starts with the heading words', () => {
    expect(dropRepeatedHeading('From the team at BTS, a quiet week.', 'From the team')).toBe('From the team at BTS, a quiet week.');
  });

  it('leaves other text alone', () => {
    expect(dropRepeatedHeading('  The grey zone is shrinking.\n\nMore.  ', 'Custody')).toBe('The grey zone is shrinking.\n\nMore.');
  });
});

describe('assembleNewsletter — repeated headings', () => {
  it('drops "From the team" even when the intro writes it', () => {
    const md = assembleNewsletter({
      title: 'The Treasury Note — 29 December 2026',
      date: new Date('2026-12-29T00:00:00+11:00'),
      intro: '**From the team**\n\nThe news this week sits at an odd angle.',
      outro: 'Until next time.',
      stories: [{ story_id: 's1', title: 'Higher lows', body: '**Higher lows**\n\nEvery cycle leaves a higher floor.', word_count: 6 }] as never,
      company: { trading_name: 'Bitcoin Treasury Solutions' },
    });
    expect(md).not.toContain('From the team');
    expect(md).toContain('The news this week sits at an odd angle.');
    expect(md.match(/Higher lows/g)).toHaveLength(1);
  });
});

