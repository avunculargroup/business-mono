import { describe, expect, it } from 'vitest';
import {
  MAX_KEY_POINTS,
  MAX_REPORT_CHARS,
  buildDraftLexPrompt,
  buildDraftPrompt,
  draftProblem,
  publishedOn,
  publisherName,
  tidyDraft,
} from './prompts.js';

describe('publisherName', () => {
  it('drops the series and spells out a short form', () => {
    expect(publisherName('BIS — Research papers')).toBe('Bank for International Settlements');
    expect(publisherName('River Financial — Earlier reports')).toBe('River');
    expect(publisherName('Federal Reserve — FEDS Notes')).toBe('Federal Reserve Board');
  });

  it('keeps a publisher it has no short form for', () => {
    expect(publisherName('Bank of England — Publications')).toBe('Bank of England');
  });
});

describe('publishedOn', () => {
  it('shows a date read from the page or the feed', () => {
    expect(publishedOn('2026-12-23', 'scraped')).toBe('2026-12-23');
  });

  it('shows no date a PDF or the server made up', () => {
    // ECB working papers carry their template's 2016 date in their metadata.
    expect(publishedOn('2016-07-04', 'pdf_metadata')).toBeNull();
    expect(publishedOn('2026-12-29', 'http_last_modified')).toBeNull();
    expect(publishedOn(null, 'scraped')).toBeNull();
  });
});

describe('tidyDraft', () => {
  it('trims, drops empty and repeated points, and caps them', () => {
    const tidy = tidyDraft({
      kind: 'quarterly review',
      summary: '  The BIS reports higher real yields.  ',
      key_points: ['- One.', 'One.', '', 'Two.', 'Three.', 'Four.', 'Five.', 'Six.'],
    });
    expect(tidy.kind).toBe('Quarterly review');
    expect(tidy.summary).toBe('The BIS reports higher real yields.');
    expect(tidy.keyPoints).toEqual(['One.', 'Two.', 'Three.', 'Four.', 'Five.']);
    expect(tidy.keyPoints).toHaveLength(MAX_KEY_POINTS);
  });

  it('calls it a report when the model names no kind', () => {
    expect(tidyDraft({ kind: ' ', summary: 'S.', key_points: [] }).kind).toBe('Report');
  });
});

describe('draftProblem', () => {
  it('accepts a short summary', () => {
    expect(draftProblem({ summary: 'River estimates businesses hold 8% of bitcoin.', keyPoints: [] })).toBeNull();
  });

  it('rejects an empty, long or working-notes summary', () => {
    expect(draftProblem({ summary: '', keyPoints: [] })).toBe('no summary');
    expect(draftProblem({ summary: 'word '.repeat(80), keyPoints: [] })).toMatch(/80 words/);
    expect(draftProblem({ summary: 'Let me read the report first.', keyPoints: [] })).toMatch(/working notes/);
  });
});

describe('the prompts', () => {
  it('give Charlie the report, cut to length, and the rule against advice', () => {
    const prompt = buildDraftPrompt({
      title: 'BIS Quarterly Review',
      publisher: 'Bank for International Settlements',
      body: 'x'.repeat(MAX_REPORT_CHARS + 10),
    });
    expect(prompt).toContain('Title: BIS Quarterly Review');
    expect(prompt).toContain('[…cut]');
    expect(prompt).toContain('never what a reader should do');
  });

  it('give Lex the summary and every key point', () => {
    const prompt = buildDraftLexPrompt({
      title: 'T',
      publisher: 'P',
      summary: 'The summary.',
      keyPoints: ['First point.', 'Second point.'],
    });
    expect(prompt).toContain('The summary.');
    expect(prompt).toContain('- First point.\n- Second point.');
    expect(prompt).toContain('SMSF trustees');
  });
});
