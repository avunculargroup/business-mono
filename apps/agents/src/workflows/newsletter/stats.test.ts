import { describe, it, expect } from 'vitest';
import { dueForRead, findSentCampaign, issueStatsRow, publicLinks, sentAtOf, subscriberEvents } from './stats.js';

const now = new Date('2027-01-06T00:00:00Z');
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600_000).toISOString();

describe('sentAtOf', () => {
  it('uses the send time, or a scheduled time once it has passed', () => {
    expect(sentAtOf({ mailjet_sent_at: hoursAgo(2), mailjet_scheduled_for: null }, now)).toBe(hoursAgo(2));
    expect(sentAtOf({ mailjet_sent_at: null, mailjet_scheduled_for: hoursAgo(1) }, now)).toBe(hoursAgo(1));
    expect(sentAtOf({ mailjet_sent_at: null, mailjet_scheduled_for: hoursAgo(-3) }, now)).toBeNull();
    expect(sentAtOf({ mailjet_sent_at: null, mailjet_scheduled_for: null }, now)).toBeNull();
  });
});

describe('dueForRead', () => {
  it('reads a new issue straight away', () => {
    expect(dueForRead(hoursAgo(1), null, now)).toBe(true);
  });
  it('reads hourly in the first week', () => {
    expect(dueForRead(hoursAgo(30), hoursAgo(0.5), now)).toBe(false);
    expect(dueForRead(hoursAgo(30), hoursAgo(1), now)).toBe(true);
  });
  it('reads daily after the first week', () => {
    expect(dueForRead(hoursAgo(24 * 10), hoursAgo(5), now)).toBe(false);
    expect(dueForRead(hoursAgo(24 * 10), hoursAgo(24), now)).toBe(true);
  });
  it('stops a month after the first week', () => {
    expect(dueForRead(hoursAgo(24 * 40), null, now)).toBe(false);
  });
});

describe('findSentCampaign', () => {
  const draft = { id: 14960010, status: 2, listId: 9, subject: 'The Treasury Block, 5 January 2027', campaignId: null, deliveredAt: null };
  it("matches the campaign that names the draft", () => {
    const campaigns = [
      { id: 1, newsletterId: 5, subject: draft.subject, sentAt: hoursAgo(1) },
      { id: 2, newsletterId: 14960010, subject: 'other', sentAt: hoursAgo(9) },
    ];
    expect(findSentCampaign(draft, campaigns, hoursAgo(1))).toBe(2);
  });
  it("falls back to the draft's own campaign id, then the same subject nearest the send", () => {
    expect(findSentCampaign({ ...draft, campaignId: 77 }, [], hoursAgo(1))).toBe(77);
    const campaigns = [
      { id: 3, newsletterId: null, subject: draft.subject, sentAt: hoursAgo(30) },
      { id: 4, newsletterId: null, subject: draft.subject, sentAt: hoursAgo(1) },
    ];
    expect(findSentCampaign(draft, campaigns, hoursAgo(1))).toBe(4);
    expect(findSentCampaign(draft, [], hoursAgo(1))).toBeNull();
  });
});

describe('issueStatsRow', () => {
  it('counts what reached an inbox and keeps the top ten links', () => {
    const links = Array.from({ length: 12 }, (_, i) => ({ url: `https://x.test/${i}`, people: 12 - i, clicks: 12 - i }));
    const row = issueStatsRow({
      runId: 'r1',
      campaignId: 2,
      listId: 9,
      listName: 'Dev Testing',
      sentAt: hoursAgo(1),
      counters: { sent: 100, opened: 40, clicked: 6, hardBounced: 2, softBounced: 1, blocked: 0, spam: 0, unsubscribed: 1 },
      links,
      now,
    });
    expect(row).toMatchObject({ delivered: 97, bounced: 3, clicked: 6, list_name: 'Dev Testing', read_error: null });
    expect(row.links).toHaveLength(10);
  });
});

describe('subscriberEvents', () => {
  it('records joins with a date and leaves', () => {
    const rows = subscriberEvents(9, 'The Treasury Block', [
      { email: 'a@x.test', subscribedAt: hoursAgo(5), unsubscribedAt: null, isUnsubscribed: false },
      { email: 'b@x.test', subscribedAt: hoursAgo(50), unsubscribedAt: hoursAgo(2), isUnsubscribed: true },
      { email: 'c@x.test', subscribedAt: null, unsubscribedAt: null, isUnsubscribed: false },
    ]);
    expect(rows.map((r) => `${r.email} ${r.kind}`)).toEqual(['a@x.test joined', 'b@x.test joined', 'b@x.test left']);
  });
});

describe('publicLinks', () => {
  it("drops readers' unsubscribe links and strips query strings", () => {
    expect(
      publicLinks([
        { url: 'https://hq.btreasury.com.au/unsubscribe?t=abc', people: 1, clicks: 1 },
        { url: 'https://www.theblock.co/post/1?utm_source=mj', people: 2, clicks: 3 },
        { url: 'https://www.theblock.co/post/1?utm_source=other', people: 1, clicks: 1 },
        { url: 'not a url', people: 5, clicks: 5 },
      ]),
    ).toEqual([{ url: 'https://www.theblock.co/post/1', people: 3, clicks: 4 }]);
  });
});
