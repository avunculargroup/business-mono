import { describe, it, expect } from 'vitest';
import { parseIssue, pastProseBrief, pastStoriesBrief, repeatedPhrases } from './recentIssues.js';

const issue = [
  '# The Treasury Note — 26 December 2026',
  '*26 December 2026 | Bitcoin Treasury Solutions*',
  '',
  '---',
  '',
  '## From the team',
  '',
  'Christmas week brought the clearest signal yet that custody is becoming a board question.',
  '',
  '---',
  '',
  '## Custody gets rules',
  '',
  'Treasury released draft legislation for digital asset platforms. It sets licensing for custodians.',
  '',
  'Further reading: [ASIC](https://asic.gov.au/x)',
  '',
  '---',
  '',
  '## ETF flows turn',
  '',
  'Money went back into the funds after three weeks of outflows.',
  '',
  '---',
  '',
  "## That's it for this issue",
  '',
  'See you next Tuesday.',
  '',
  '*Bitcoin for Australian balance sheets*',
  '*ABN 82 683 088 173 | btreasury.com.au*',
  '',
].join('\n');

describe('parseIssue', () => {
  it('splits an issue into its intro, stories and outro, without links or footer', () => {
    const parsed = parseIssue(issue);
    expect(parsed.title).toBe('The Treasury Note — 26 December 2026');
    expect(parsed.intro).toBe('Christmas week brought the clearest signal yet that custody is becoming a board question.');
    expect(parsed.stories.map((s) => s.heading)).toEqual(['Custody gets rules', 'ETF flows turn']);
    expect(parsed.stories[0]!.body).not.toContain('Further reading');
    expect(parsed.outro).toBe('See you next Tuesday.');
  });

  it('reads an intro with no heading, as issues are written from 28 Dec 2026', () => {
    const parsed = parseIssue(issue.replace('## From the team\n\n', ''));
    expect(parsed.intro).toContain('Christmas week brought');
    expect(parsed.stories).toHaveLength(2);
  });
});

describe('pastStoriesBrief', () => {
  it('lists each story with its first sentence', () => {
    const brief = pastStoriesBrief([parseIssue(issue)]);
    expect(brief).toContain('The Treasury Note — 26 December 2026');
    expect(brief).toContain('- Custody gets rules: Treasury released draft legislation for digital asset platforms.');
    expect(brief).toContain('- ETF flows turn:');
  });
});

describe('pastProseBrief', () => {
  it('carries the wording, cut to the room given', () => {
    const brief = pastProseBrief([parseIssue(issue)], 60);
    expect(brief.startsWith('--- The Treasury Note — 26 December 2026 ---')).toBe(true);
    expect(brief.endsWith('…')).toBe(true);
  });
});

describe('repeatedPhrases', () => {
  const past = [parseIssue(issue)];

  it('finds a run of six or more words the draft shares with a recent issue', () => {
    const draft = 'This week brought the clearest signal yet that custody is becoming a board question, again.';
    expect(repeatedPhrases(draft, past)).toEqual(['week brought the clearest signal yet that custody is becoming a board question']);
  });

  it('ignores case and curly quotes, and shorter overlaps', () => {
    expect(repeatedPhrases('MONEY WENT BACK INTO THE FUNDS today.', past)).toEqual(['money went back into the funds']);
    expect(repeatedPhrases('Money went back in.', past)).toEqual([]);
  });

  it('finds nothing with no recent issues, or in the footer', () => {
    expect(repeatedPhrases('Money went back into the funds.', [])).toEqual([]);
    expect(repeatedPhrases('Bitcoin for Australian balance sheets and more words here', past)).toEqual([]);
  });
});
