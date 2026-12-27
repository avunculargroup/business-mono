import { describe, expect, it } from 'vitest';
import type { LawItem } from '@platform/data';
import { lawChange, lawIndex } from './lawChanges';
import type { StoredLawCitation } from './store';

const ITEM: LawItem = {
  slug: 'sample',
  kind: 'case',
  title: 'Sample',
  citation: '[2025] FCAFC 1',
  authority: 'Federal Court',
  datedOn: '2025-04-22',
  summary: 'Summary.',
  standing: 'current',
  standingNote: null,
  standingCheckedAt: '2026-05-01T00:00:00Z',
  aliases: [],
};

const CITED: StoredLawCitation = {
  id: 'p1:sample',
  packId: 'p1',
  item: ITEM,
  sourceUrl: null,
  citedAt: '2026-05-02T00:00:00Z',
};

describe('lawChange', () => {
  it('says nothing when the list could not be read', () => {
    expect(lawChange(CITED, lawIndex(null))).toBeNull();
  });

  it('says nothing when only the check date or the summary moved', () => {
    const now = { ...ITEM, standingCheckedAt: '2026-12-01T00:00:00Z', summary: 'Reworded.' };
    expect(lawChange(CITED, lawIndex([now]))).toBeNull();
  });

  it('gives the new standing by its note, or by its label', () => {
    const noted: LawItem = { ...ITEM, standing: 'overturned', standingNote: 'Overturned by the High Court.' };
    expect(lawChange(CITED, lawIndex([noted]))).toEqual({
      kind: 'standing',
      now: noted,
      line: 'Overturned by the High Court.',
    });

    const bare: LawItem = { ...ITEM, standing: 'under_appeal' };
    expect(lawChange(CITED, lawIndex([bare]))?.line).toBe('Now under appeal.');
  });

  it('says when the entry is no longer listed', () => {
    expect(lawChange(CITED, lawIndex([]))?.kind).toBe('unlisted');
  });
});
