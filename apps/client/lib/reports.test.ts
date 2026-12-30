import { describe, expect, it } from 'vitest';
import type { ClientReport } from '@platform/data';
import { formatLine, groupReports, isNewReport, metaLine, publishersOf, reportDate } from './reports';

const NOW = new Date('2026-12-30T01:00:00Z');

function report(over: Partial<ClientReport> = {}): ClientReport {
  return {
    slug: 'r',
    title: 'A report',
    publisherName: 'Bank for International Settlements',
    kind: 'Quarterly review',
    publishedOn: null,
    addedAt: '2026-12-29T03:00:00Z',
    sourceUrl: 'https://www.bis.org/r',
    format: 'html',
    pageCount: null,
    summary: 'S.',
    keyPoints: [],
    coverUrl: null,
    coverKind: null,
    ...over,
  };
}

describe('isNewReport', () => {
  it('is new for two days after it is added', () => {
    expect(isNewReport(report({ addedAt: '2026-12-28T02:00:00Z' }), NOW)).toBe(true);
    expect(isNewReport(report({ addedAt: '2026-12-28T00:30:00Z' }), NOW)).toBe(false);
  });

  it('is never new with no date, or a date to come', () => {
    expect(isNewReport(report({ addedAt: '' }), NOW)).toBe(false);
    expect(isNewReport(report({ addedAt: '2026-12-31T00:00:00Z' }), NOW)).toBe(false);
  });
});

describe('reportDate and metaLine', () => {
  it("use the publisher's date when it gave one", () => {
    expect(reportDate(report({ publishedOn: '2026-12-23' }))).toBe('23 Dec 2026');
  });

  it('fall back to the Melbourne day it was added', () => {
    // 29 Dec 15:00 UTC is 30 Dec in Melbourne.
    expect(reportDate(report({ addedAt: '2026-12-29T15:00:00Z' }))).toBe('30 Dec 2026');
    expect(metaLine(report())).toBe('Bank for International Settlements · Quarterly review · 29 Dec 2026');
  });
});

describe('formatLine', () => {
  it('names a web page, or a PDF with its pages', () => {
    expect(formatLine(report())).toBe('Web page');
    expect(formatLine(report({ format: 'pdf', pageCount: 8 }))).toBe('PDF · 8 pages');
    expect(formatLine(report({ format: 'pdf', pageCount: null }))).toBe('PDF');
  });
});

describe('groupReports', () => {
  it('puts the past seven days first, then one group a month', () => {
    const groups = groupReports(
      [
        report({ slug: 'a', addedAt: '2026-12-29T00:00:00Z' }),
        report({ slug: 'b', addedAt: '2026-12-10T00:00:00Z' }),
        report({ slug: 'c', addedAt: '2026-11-20T00:00:00Z' }),
      ],
      NOW,
    );
    expect(groups.map((group) => [group.title, group.reports.map((one) => one.slug)])).toEqual([
      ['This week', ['a']],
      ['December 2026', ['b']],
      ['November 2026', ['c']],
    ]);
  });
});

describe('publishersOf', () => {
  it('counts each publisher, A to Z', () => {
    expect(
      publishersOf([report({ publisherName: 'River' }), report(), report({ publisherName: 'River' })]),
    ).toEqual([
      { name: 'Bank for International Settlements', count: 1 },
      { name: 'River', count: 2 },
    ]);
  });
});
