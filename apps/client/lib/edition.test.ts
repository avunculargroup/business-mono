import { describe, it, expect } from 'vitest';
import type { Brief } from '@platform/data';
import {
  editionDate,
  editionDay,
  editionKey,
  editionLede,
  editionMonth,
  editionPath,
  isEditionKey,
  previousBrief,
  shortDate,
} from './edition';

function brief(overrides: Partial<Brief> = {}): Brief {
  return {
    id: 'b',
    publishedAt: '2026-12-11T00:00:00Z',
    narration: '',
    findings: [],
    isQuietDay: false,
    ...overrides,
  };
}

const finding = {
  id: 'f',
  findingType: 'streak' as const,
  headline: 'h',
  detail: '',
  evidence: [],
  asAt: '2026-12-11',
  provenance: [],
};

describe('editionDate', () => {
  it('formats in Melbourne time, not UTC', () => {
    // 20:00 UTC on the 11th is the morning of the 12th in Melbourne (AEDT).
    expect(editionDate('2026-12-11T20:00:00Z')).toBe('Saturday 12 December 2026');
    expect(editionDate('2026-12-11T00:00:00Z')).toBe('Friday 11 December 2026');
  });

  it('returns null for an unreadable date', () => {
    expect(editionDate('not a date')).toBeNull();
  });

  it('drops the year for the end of the edition', () => {
    expect(editionDay('2026-12-11T00:00:00Z')).toBe('Friday 11 December');
  });
});

describe('editionLede', () => {
  it('states the counts in words', () => {
    expect(editionLede(brief({ findings: [finding, finding, finding] }), 2)).toBe(
      '3 findings and 2 register changes.',
    );
  });

  it('handles singulars and says nothing for a zero', () => {
    expect(editionLede(brief({ findings: [finding] }), 0)).toBe('1 finding.');
    expect(editionLede(brief(), 1)).toBe('1 register change.');
  });

  it('reads a quiet day as a quiet day', () => {
    expect(editionLede(brief({ isQuietDay: true }), 3)).toBe('A quiet day.');
  });

  it('returns null rather than a zero count', () => {
    expect(editionLede(brief(), 0)).toBeNull();
  });
});

describe('previousBrief', () => {
  const current = brief({ id: 'now', publishedAt: '2026-12-11T00:00:00Z' });

  it('picks the latest strictly earlier brief, whatever the array order', () => {
    const older = brief({ id: 'older', publishedAt: '2026-12-08T00:00:00Z' });
    const prior = brief({ id: 'prior', publishedAt: '2026-12-10T00:00:00Z' });

    expect(previousBrief(current, [older, current, prior])?.id).toBe('prior');
    expect(previousBrief(current, [prior, older, current])?.id).toBe('prior');
  });

  it('returns null when nothing is earlier', () => {
    expect(previousBrief(current, [current])).toBeNull();
    expect(previousBrief(current, [])).toBeNull();
  });
});

describe('shortDate', () => {
  it('formats a calendar day as that day', () => {
    expect(shortDate('2026-12-10')).toBe('10 Dec');
  });

  it('formats a timestamp in Melbourne time', () => {
    // 20:00 UTC on the 10th is the 11th in Melbourne.
    expect(shortDate('2026-12-10T20:00:00Z')).toBe('11 Dec');
  });

  it('returns null for an unreadable date', () => {
    expect(shortDate('soon')).toBeNull();
  });
});

describe('edition dates', () => {
  it('keys an edition by its own date, not shifted into Melbourne time', () => {
    expect(editionKey({ publishedAt: '2026-12-11' })).toBe('2026-12-11');
    expect(editionPath({ publishedAt: '2026-12-11T20:00:00Z' })).toBe('/editions/2026-12-11');
  });

  it('names the month an edition belongs to', () => {
    expect(editionMonth({ publishedAt: '2026-12-01' })).toBe('December 2026');
  });

  it('accepts only real calendar dates as an edition key', () => {
    expect(isEditionKey('2026-12-11')).toBe(true);
    expect(isEditionKey('2026-02-30')).toBe(false);
    expect(isEditionKey('2026-12-1')).toBe(false);
    expect(isEditionKey('latest')).toBe(false);
  });
});
