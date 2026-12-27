import { describe, expect, it } from 'vitest';
import type { LawItem } from '@platform/data';
import { datedLine, isLawKind, lawDate, lawEntriesFor } from './law';

function item(slug: string, title: string, aliases: string[]): LawItem {
  return {
    slug,
    kind: 'case',
    title,
    citation: '',
    authority: 'High Court of Australia',
    datedOn: '2026-06-17',
    summary: '',
    standing: 'current',
    standingNote: null,
    standingCheckedAt: '',
    aliases,
  };
}

const ITEMS = [
  item('block-earner', 'ASIC v Web3 Ventures', ['Block Earner', 'Web3 Ventures']),
  item('sole-purpose', 'Sole purpose test', ['sole purpose test']),
  item('no-aliases', 'A case with none', []),
];

describe('lawEntriesFor', () => {
  it('links an entry a headline names by alias, each once, in the given order', () => {
    const chips = lawEntriesFor(ITEMS, {
      texts: ['High Court rules on Block Earner', 'What the sole purpose test asks', 'Block Earner again'],
    });
    expect(chips).toEqual([
      { slug: 'block-earner', title: 'ASIC v Web3 Ventures' },
      { slug: 'sole-purpose', title: 'Sole purpose test' },
    ]);
  });

  it('does not match a title that is not an alias, or part of a word', () => {
    expect(lawEntriesFor(ITEMS, { texts: ['A case with none', 'Block Earners'] })).toEqual([]);
  });

  it('links nothing for a section with no text', () => {
    expect(lawEntriesFor(ITEMS, {})).toEqual([]);
    expect(lawEntriesFor(ITEMS, { texts: [' '] })).toEqual([]);
  });
});

describe('dates and labels', () => {
  it('reads a day without shifting it by time zone', () => {
    expect(lawDate('2026-06-17')).toBe('17 Jun 2026');
    expect(lawDate(null)).toBeNull();
    expect(lawDate('17 June')).toBeNull();
  });

  it('says how each kind is dated', () => {
    expect(datedLine({ authority: 'High Court', datedOn: '2026-06-17', kind: 'case' })).toBe(
      'High Court · decided 17 Jun 2026',
    );
    expect(datedLine({ authority: 'Parliament', datedOn: null, kind: 'legislation' })).toBe('Parliament');
  });

  it('knows its kinds', () => {
    expect(isLawKind('ruling')).toBe(true);
    expect(isLawKind('statute')).toBe(false);
    expect(isLawKind(undefined)).toBe(false);
  });
});
