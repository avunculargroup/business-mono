import { describe, expect, it } from 'vitest';
import { checkMinuteCopy } from './minuteCopy.js';

describe('checkMinuteCopy', () => {
  it('passes plain, factual copy', () => {
    const text =
      '## The investment strategy\n\nTrustees must formulate and give effect to a written investment strategy.';
    expect(checkMinuteCopy(text)).toEqual([]);
  });

  it('flags the copy lint constructions and the words to avoid, once per rule', () => {
    const rules = checkMinuteCopy(
      'Trustees should review it. It is not a forecast but a record, rather than a guess. Trustees should ask.',
    ).map((flag) => flag.rule);
    expect(rules).toEqual(['"not X but Y"', '"rather than"', '"should"']);
  });

  it('reads a phrase split across lines', () => {
    expect(checkMinuteCopy('the best\npractice').map((f) => f.rule)).toEqual(['"best"']);
  });

  it('leaves words that only contain a banned word alone', () => {
    expect(checkMinuteCopy('A laptop holds the keys. The topic is custody. Cryptography secures it.')).toEqual([]);
  });

  it('flags an exclamation mark, though not a markdown image', () => {
    expect(checkMinuteCopy('Done!').map((f) => f.rule)).toEqual(['an exclamation mark']);
    expect(checkMinuteCopy('![chart](https://example.com/a.png)')).toEqual([]);
  });

  it('records the words that matched', () => {
    expect(checkMinuteCopy('We recommended it.')).toEqual([{ rule: '"recommend"', match: 'recommended' }]);
  });
});
