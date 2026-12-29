import { describe, it, expect } from 'vitest';
import {
  closingParagraph,
  dashCount,
  draftFixes,
  formulaicClose,
  isTitleCase,
  sentenceCaseTitle,
  sharedClosings,
  stockPhrases,
  uncheckedFigures,
} from './quality.js';

// Lines from the 26 December 2026 issue, which Chris read on 29 Dec.
const premium = `Most bitcoin treasury companies now trade below the value of the bitcoin they hold. That is not a typo.

Of 38 public companies tracked for their bitcoin holdings, 25 sit below 1× mNAV — the ratio of share price to net bitcoin value per share. The median is 0.73×. Even Strategy, the giant with 855,000 bitcoin on its books, trades at a 30% discount.

Meanwhile, South Korean firm Bitmax sold every bitcoin it owned. The stock jumped 30%. Markets did not punish the exit — they rewarded it.

For Australian businesses weighing up a bitcoin allocation, the lesson is not "don't do it."`;

describe('stockPhrases', () => {
  it('finds the stock phrases', () => {
    expect(stockPhrases(premium)).toEqual(['that is not a typo']);
    expect(stockPhrases('The Premium Has Left the Building')).toEqual(['has left the building']);
    expect(stockPhrases('Holders are battening down.')).toEqual(['battening down']);
    expect(stockPhrases('Some text.\n\nThe reshuffling continues.\n')).toEqual(['"The … continues." as a closing line']);
    expect(stockPhrases("Five stories. Let's make sense of what actually happened.")).toEqual(["let's make sense of"]);
    expect(stockPhrases('The Fed held rates.')).toEqual([]);
  });
});

describe('dashCount', () => {
  it('counts aside dashes, not ranges', () => {
    expect(dashCount(premium)).toBe(2);
    expect(dashCount('Rates rose to 4.00–4.25%.')).toBe(0);
    expect(dashCount('A pause – then a rise.')).toBe(1);
  });
});

describe('closings', () => {
  it('reads the last paragraph and spots a formula', () => {
    expect(closingParagraph(`${premium}\n\nFurther reading: [x](https://x.com)`)).toMatch(/^For Australian businesses/);
    expect(formulaicClose(premium)).toBe(true);
    expect(formulaicClose('Body.\n\nPaper losses only crystallise if you sell.')).toBe(false);
  });

  it('names the later stories whose closing starts like an earlier one', () => {
    const stories = [
      { story_id: 'a', body: 'x\n\nFor Australian businesses weighing up an allocation, think.' },
      { story_id: 'b', body: 'y\n\nPaper losses only crystallise if you sell.' },
      { story_id: 'c', body: 'z\n\nFor Australian businesses weighing a bitcoin allocation, watch.' },
    ];
    expect(sharedClosings(stories)).toEqual(['c']);
  });
});

describe('sentenceCaseTitle', () => {
  it('puts a Title Case heading in sentence case, keeping names', () => {
    const body = 'If you hold bitcoin in Australia, the rules changed. Even Strategy trades lower, and ASIC moved.';
    expect(sentenceCaseTitle("Australia's Legal Rulebook Just Got a Rewrite", body)).toBe("Australia's legal rulebook just got a rewrite");
    expect(sentenceCaseTitle('The Premium Has Left the Building', body)).toBe('The premium has left the building');
    expect(sentenceCaseTitle('Higher Lows, Harder Money', body)).toBe('Higher lows, harder money');
    expect(sentenceCaseTitle('Why ASIC And Strategy Matter Now', body)).toBe('Why ASIC and Strategy matter now');
  });

  it('leaves a sentence case heading as it is', () => {
    expect(isTitleCase('Strategy keeps buying through a $26 billion paper loss')).toBe(false);
    expect(sentenceCaseTitle('The quiet reshuffle', '')).toBe('The quiet reshuffle');
  });
});

describe('uncheckedFigures', () => {
  it('lists the figures no source gives', () => {
    const body =
      'The Fed lifted rates to 4.00–4.25%, and PMI slipped to 51.3. At a US$45,000 reference price, losses are US$25.9 billion. Strategy holds 855,000 BTC, more than in 2025.';
    const sources = 'Strategy now holds 855000 BTC. Composite PMI fell to 51.3 in December.';
    expect(uncheckedFigures(body, sources)).toEqual(['4.00–4.25%', 'US$45,000', 'US$25.9 billion']);
  });

  it('is empty when every figure is in the sources', () => {
    expect(uncheckedFigures('The median is 0.73×, with 25 of 38 below.', 'median 0.73x; 25 of 38 companies')).toEqual([]);
  });
});

describe('draftFixes', () => {
  it('names each fix the draft needs', () => {
    const fixes = draftFixes(premium);
    expect(fixes).toHaveLength(3);
    expect(fixes[0]).toMatch(/that is not a typo/);
    expect(fixes[1]).toMatch(/it has 2/);
    expect(fixes[2]).toMatch(/End on the story's own last point/);
    expect(draftFixes('Strategy added 1,500 bitcoin.\n\nPaper losses only crystallise if you sell.')).toEqual([]);
  });
});
