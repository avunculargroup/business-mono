import { describe, expect, it } from 'vitest';
import { toDraftChecks } from './draftChecks';

describe('toDraftChecks', () => {
  it('is null for an entry a founder typed in', () => {
    expect(toDraftChecks({ lex_verdict: null, copy_flags: null, draft_sources: null })).toBeNull();
  });

  it('reads what the drafting pipeline stored', () => {
    expect(
      toDraftChecks({
        lex_verdict: {
          passes: false,
          rationale: 'Tells trustees what to hold.',
          flags: [{ quote: 'trustees should hold', issue: 'Reads as a recommendation.' }],
          suggested_rewrite: 'Trustees decide what the fund holds.',
        },
        copy_flags: [{ rule: '"should"', match: 'should' }],
        draft_sources: [{ url: 'https://www.ato.gov.au/a', title: 'ATO', read: true }],
      }),
    ).toEqual({
      lex: {
        passes: false,
        rationale: 'Tells trustees what to hold.',
        flags: [{ quote: 'trustees should hold', issue: 'Reads as a recommendation.' }],
        suggestedRewrite: 'Trustees decide what the fund holds.',
      },
      copyFlags: [{ rule: '"should"', match: 'should' }],
      sources: [{ url: 'https://www.ato.gov.au/a', title: 'ATO', read: true }],
    });
  });

  it('drops fields in the wrong shape, and sources that are not https', () => {
    expect(
      toDraftChecks({
        lex_verdict: { passes: 'yes' },
        copy_flags: [{ rule: 3 }, 'x'],
        draft_sources: [{ url: 'javascript:alert(1)', read: true }, { url: 'https://a.gov.au' }],
      }),
    ).toEqual({ lex: null, copyFlags: [], sources: [{ url: 'https://a.gov.au', title: null, read: false }] });
  });
});
