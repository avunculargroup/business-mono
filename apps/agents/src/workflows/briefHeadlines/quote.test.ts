import { describe, expect, it } from 'vitest';
import { buildQuotePrompt, decideQuotes, findQuoteCandidates, type QuoteStory } from './quote.js';

const story = (body: string, overrides: Partial<QuoteStory> = {}): QuoteStory => ({
  newsItemId: 'n1',
  title: 'Treasurers weigh custody options',
  publisher: 'Example Wire',
  body,
  ...overrides,
});

const SPOKEN =
  'Jane Citizen, chief financial officer at Example Holdings, spoke on Tuesday. "Our board asked who holds the keys before it asked anything else," Citizen said. She added more.';

describe('findQuoteCandidates', () => {
  it('copies a spoken line word for word, and shows a trailing comma as a full stop', () => {
    const [candidate, ...rest] = findQuoteCandidates([story(SPOKEN)]);

    expect(rest).toHaveLength(0);
    expect(candidate!.text).toBe('Our board asked who holds the keys before it asked anything else.');
    expect(SPOKEN).toContain(candidate!.text.slice(0, -1));
    expect(candidate!.context).toContain('Citizen said');
  });

  it('takes curly quote marks too', () => {
    const body = 'He told reporters: “Custody is the first question every auditor asks us about now.” The rest.';
    expect(findQuoteCandidates([story(body)]).map((c) => c.text)).toEqual([
      'Custody is the first question every auditor asks us about now.',
    ]);
  });

  it('leaves out part sentences, citations, links and lines nobody is said to have spoken', () => {
    const bodies = [
      'Moreno said the agencies could get "80% through a very rigorous rulemaking process that can\'t be unwound."',
      'As the authors said, see "[Dealer Balance Sheet Constraints: Evidence from Dealer Data](https://doi.org/x)," FEDS Notes.',
      'The report is titled "Global Asset Management 2026: An Imperative for Growth and New Economics." It runs long.',
      'Short: "Too short to be a quote," she said.',
    ];

    expect(findQuoteCandidates(bodies.map((body, i) => story(body, { newsItemId: `n${i}` })))).toEqual([]);
  });

  it('keeps no more than eight lines from one story', () => {
    const body = Array.from(
      { length: 12 },
      (_, i) => `"Line number ${i} is a complete sentence about custody and audit," she said.`,
    ).join('\n');
    expect(findQuoteCandidates([story(body)])).toHaveLength(8);
  });
});

describe('decideQuotes', () => {
  const stories = [story(SPOKEN)];
  const candidates = findQuoteCandidates(stories);
  const verdict = (overrides: Record<string, unknown> = {}) => ({
    index: 0,
    compliance_class: 'neutral',
    person_speaking: true,
    speaker_name: 'Jane Citizen',
    speaker_role: 'Chief financial officer, Example Holdings',
    stands_alone: true,
    notes: '',
    ...overrides,
  });

  it('chooses a neutral line from a named person that stands alone', () => {
    const [decision] = decideQuotes({ verdicts: [verdict()], pick: 0 }, candidates, stories);
    expect(decision).toMatchObject({
      verdict: 'chosen',
      speakerName: 'Jane Citizen',
      speakerRole: 'Chief financial officer, Example Holdings',
    });
  });

  it('withholds a line Lex reads as a price call', () => {
    const [decision] = decideQuotes(
      { verdicts: [verdict({ compliance_class: 'valuation_adjacent', notes: 'a price forecast' })], pick: 0 },
      candidates,
      stories,
    );
    expect(decision).toMatchObject({ verdict: 'withheld', notes: 'a price forecast' });
  });

  it('sets aside a speaker the article never names, and a line that needs the article', () => {
    expect(decideQuotes({ verdicts: [verdict({ speaker_name: 'Someone Else' })], pick: 0 }, candidates, stories)[0])
      .toMatchObject({ verdict: 'set_aside', speakerName: null, notes: 'No named person the article names' });
    expect(decideQuotes({ verdicts: [verdict({ stands_alone: false })], pick: 0 }, candidates, stories)[0])
      .toMatchObject({ verdict: 'set_aside', notes: 'Needs the article around it' });
    expect(decideQuotes({ verdicts: [verdict({ speaker_name: 'Example Wire' })], pick: 0 }, candidates, stories)[0])
      .toMatchObject({ verdict: 'set_aside' });
  });

  it('shows no quote when Lex picks none, and falls back from a pick that failed a check', () => {
    expect(decideQuotes({ verdicts: [verdict()], pick: null }, candidates, stories)[0]!.verdict).toBe('passed');
    expect(decideQuotes({ verdicts: [verdict()], pick: 7 }, candidates, stories)[0]!.verdict).toBe('chosen');
  });

  it('fails closed on an answer it cannot read', () => {
    expect(decideQuotes(null, candidates, stories)).toEqual([
      expect.objectContaining({ verdict: 'set_aside', speakerName: null }),
    ]);
  });
});

describe('buildQuotePrompt', () => {
  it('lists each line with its story and the text around it', () => {
    const stories = [story(SPOKEN)];
    const prompt = buildQuotePrompt(findQuoteCandidates(stories), stories);
    expect(prompt).toContain('0. From "Treasurers weigh custody options" (Example Wire)');
    expect(prompt).toContain('Line: "Our board asked who holds the keys before it asked anything else."');
  });
});
