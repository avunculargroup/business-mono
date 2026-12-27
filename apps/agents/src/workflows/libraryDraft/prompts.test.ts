import { describe, it, expect } from 'vitest';
import { buildDraftLexPrompt, buildDraftPrompt, buildSourcesBlock, MAX_SOURCE_CHARS, slugify } from './prompts.js';

describe('slugify', () => {
  it('makes a slug the entries table accepts', () => {
    expect(slugify('In-house assets & related parties: what applies?')).toBe(
      'in-house-assets-and-related-parties-what-applies',
    );
    expect(slugify('Déjà vu')).toBe('deja-vu');
  });

  it('never returns an empty slug', () => {
    expect(slugify('???')).toBe('library-entry');
  });

  it('keeps a long slug short without a trailing hyphen', () => {
    const slug = slugify(`${'word '.repeat(40)}end`);
    expect(slug.length).toBeLessThanOrEqual(80);
    expect(slug.endsWith('-')).toBe(false);
  });
});

describe('buildSourcesBlock', () => {
  it('numbers each source and cuts a long one', () => {
    const block = buildSourcesBlock([
      { url: 'https://a.gov.au', title: 'A', markdown: 'short' },
      { url: 'https://b.gov.au', title: 'B', markdown: 'x'.repeat(MAX_SOURCE_CHARS + 10) },
    ]);
    expect(block).toContain('[1] A\nhttps://a.gov.au');
    expect(block).toContain('[2] B');
    expect(block).toContain('[…cut]');
  });
});

describe('buildDraftPrompt', () => {
  it('names the reader, the copy rules and the sources', () => {
    const prompt = buildDraftPrompt({
      section: { key: 'accounting', title: 'Accounting treatment', clientType: 'corporate' },
      title: 'Impairment',
      scope: 'How impairment works.',
      sources: [{ url: 'https://aasb.gov.au', title: 'AASB 136', markdown: 'The standard says.' }],
      existingTitles: [],
    });
    expect(prompt).toContain('CFOs');
    expect(prompt).toContain('"rather than"');
    expect(prompt).toContain('"should"');
    expect(prompt).toContain('The standard says.');
    expect(prompt).toContain('(none yet)');
  });
});

describe('buildDraftLexPrompt', () => {
  it('reads a trustee entry more strictly', () => {
    const section = { key: 's', title: 'S', clientType: 'smsf' as const };
    expect(buildDraftLexPrompt({ section, title: 't', body: 'b' })).toContain('more strictly');
  });

  it('reads other entries at the usual standard', () => {
    const section = { key: 's', title: 'S', clientType: 'both' as const };
    expect(buildDraftLexPrompt({ section, title: 't', body: 'b' })).not.toContain('more strictly');
  });
});
