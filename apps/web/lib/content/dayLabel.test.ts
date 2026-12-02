import { describe, expect, it } from 'vitest';
import { ageLabel, dayLabel, isToday } from './dayLabel';

// 07:00 on Wed 2 Dec 2026 in Melbourne (AEDT, UTC+11).
const now = new Date('2026-12-01T20:00:00Z');

describe('dayLabel', () => {
  it('says Today for any time on the same Melbourne day', () => {
    expect(dayLabel('2026-12-01T13:00:00Z', now)).toBe('Today'); // 00:00 Wed
    expect(dayLabel('2026-12-01T19:40:00Z', now)).toBe('Today'); // 06:40 Wed
  });

  it('uses Melbourne days, not UTC ones', () => {
    // 12:30 UTC on 1 Dec is 23:30 Tue in Melbourne: the day before `now`.
    expect(dayLabel('2026-12-01T12:30:00Z', now)).toBe('Yesterday');
  });

  it('names older days by weekday, date and month', () => {
    expect(dayLabel('2026-11-28T00:00:00Z', now)).toBe('Sat 28 Nov');
    expect(dayLabel('2026-11-23T00:00:00Z', now)).toBe('Mon 23 Nov');
  });

  it('adds the year once it is not this one', () => {
    expect(dayLabel('2025-11-28T00:00:00Z', now)).toBe('Fri 28 Nov 2025');
  });

  it('counts calendar days across a daylight-saving change', () => {
    // Melbourne moves to AEDT on 4 Oct 2026; 5 Oct is still one day after 4 Oct.
    expect(dayLabel('2026-10-04T01:00:00Z', new Date('2026-10-05T01:00:00Z'))).toBe('Yesterday');
  });
});

describe('isToday', () => {
  it('is true only on the same Melbourne day', () => {
    expect(isToday('2026-12-01T19:40:00Z', now)).toBe(true);
    expect(isToday('2026-12-01T12:30:00Z', now)).toBe(false);
  });
});

describe('ageLabel', () => {
  it('is short and unit-suffixed', () => {
    expect(ageLabel('2026-12-01T19:48:00Z', now)).toBe('12m');
    expect(ageLabel('2026-12-01T15:00:00Z', now)).toBe('5h');
    expect(ageLabel('2026-11-28T20:00:00Z', now)).toBe('3d');
    expect(ageLabel('2026-11-10T20:00:00Z', now)).toBe('3w');
  });

  it('never goes negative for a clock slightly ahead', () => {
    expect(ageLabel('2026-12-01T20:01:00Z', now)).toBe('0m');
  });
});
