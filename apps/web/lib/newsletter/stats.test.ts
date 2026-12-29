import { describe, it, expect } from 'vitest';
import { isTestList, issueBefore, issueDate, latestRealIssue, linkLabel, rate, readAgo, withLeaves, type IssueStats } from './stats';

const issue = (over: Partial<IssueStats>): IssueStats => ({
  runId: 'r',
  publicationName: 'The Treasury Block',
  listId: 9,
  listName: 'The Treasury Block',
  sentAt: '2027-01-04T20:00:00Z',
  sent: 100,
  delivered: 98,
  opened: 40,
  clicked: 6,
  bounced: 2,
  blocked: 0,
  spam: 0,
  unsubscribed: 1,
  links: [],
  readError: null,
  readAt: '2027-01-05T00:00:00Z',
  ...over,
});

describe('rate', () => {
  it('keeps one decimal under 10%, none above', () => {
    expect(rate(6, 98)).toBe('6.1%');
    expect(rate(40, 98)).toBe('41%');
    expect(rate(0, 98)).toBe('0%');
    expect(rate(1, 0)).toBe('–');
  });
});

describe('isTestList', () => {
  it('spots a test list by its name', () => {
    expect(isTestList('Dev Testing')).toBe(true);
    expect(isTestList('The Treasury Block')).toBe(false);
    expect(isTestList(null)).toBe(false);
  });
});

describe('dates', () => {
  it('reads the issue date in Melbourne', () => {
    expect(issueDate('2027-01-04T20:00:00Z')).toBe('5 January 2027');
  });
  it('says how long ago the figures were read', () => {
    const now = new Date('2027-01-05T00:12:00Z');
    expect(readAgo('2027-01-05T00:00:00Z', now)).toBe('Read 12 min ago');
    expect(readAgo('2027-01-04T21:00:00Z', now)).toBe('Read 3 hours ago');
    expect(readAgo('2027-01-05T00:11:40Z', now)).toBe('Read just now');
  });
});

describe('linkLabel', () => {
  it('shows the site and path without the tracking', () => {
    expect(linkLabel('https://www.theblock.co/post/123/strategy-buys/?utm_source=x')).toBe('theblock.co/post/123/strategy-buys');
    expect(linkLabel('not a url')).toBe('not a url');
  });
});

describe('issueBefore and latestRealIssue', () => {
  const issues = [
    issue({ runId: 'test', listId: 3, listName: 'Dev Testing', sentAt: '2027-01-05T20:00:00Z' }),
    issue({ runId: 'b', sentAt: '2027-01-04T20:00:00Z' }),
    issue({ runId: 'a', sentAt: '2026-12-28T20:00:00Z' }),
  ];
  it('finds the real issue a leave came after', () => {
    expect(issueBefore('2027-01-06T01:00:00Z', issues)?.runId).toBe('b');
    expect(issueBefore('2027-01-01T01:00:00Z', issues)?.runId).toBe('a');
    expect(issueBefore('2026-12-01T01:00:00Z', issues)).toBeNull();
  });
  it('skips test sends for the dashboard', () => {
    expect(latestRealIssue(issues)?.runId).toBe('b');
  });
});

describe('withLeaves', () => {
  const issues = [
    issue({ runId: 'b', sentAt: '2027-01-04T20:00:00Z', unsubscribed: 0 }),
    issue({ runId: 'a', sentAt: '2026-12-28T20:00:00Z', unsubscribed: 2 }),
    issue({ runId: 'test', listId: 3, listName: 'Dev Testing', sentAt: '2026-12-29T04:34:00Z', unsubscribed: 0 }),
  ];
  const left = (listId: number, at: string) => ({ listId, email: 'x@x.test', kind: 'left' as const, occurredAt: at, listName: null });
  it("counts leaves on the issue's list until the next send to it", () => {
    const out = withLeaves(issues, [
      left(9, '2027-01-05T01:00:00Z'),
      left(9, '2027-01-06T01:00:00Z'),
      left(9, '2026-12-30T01:00:00Z'),
      left(3, '2026-12-29T04:45:00Z'),
    ]);
    expect(out.map((i) => `${i.runId} ${i.unsubscribed}`)).toEqual(['b 2', 'a 2', 'test 1']);
  });
  it("finds the issue before a leave on that leave's own list", () => {
    expect(issueBefore('2026-12-29T05:00:00Z', issues, 3)?.runId).toBe('test');
    expect(issueBefore('2026-12-29T05:00:00Z', issues, 9)?.runId).toBe('a');
  });
});
