import { describe, expect, it, vi } from 'vitest';
import {
  getMailjetSubscribers,
  mailjetConfigFromEnv,
  parseRecipients,
  summariseList,
  type Recipient,
} from './mailjetSubscribers';

const NOW = new Date('2026-12-23T06:00:00.000Z');
const daysAgo = (n: number) => NOW.getTime() - n * 24 * 60 * 60 * 1000;

describe('mailjetConfigFromEnv', () => {
  it('needs both keys and at least one list', () => {
    expect(mailjetConfigFromEnv({})).toBeNull();
    expect(mailjetConfigFromEnv({ MAILJET_API_KEY: 'a', MAILJET_SECRET_KEY: 'b' })).toBeNull();
    expect(mailjetConfigFromEnv({ MAILJET_API_KEY: 'a', MAILJET_LIST_ID: '7' })).toBeNull();
  });

  it('names each configured list and skips one without a valid id', () => {
    expect(
      mailjetConfigFromEnv({
        MAILJET_API_KEY: 'a',
        MAILJET_SECRET_KEY: 'b',
        MAILJET_LIST_ID: '7',
        MAILJET_MINUTE_LIST_ID: 'x',
      }),
    ).toEqual({ apiKey: 'a', secretKey: 'b', lists: [{ name: 'The Treasury Block', listId: 7 }] });
    expect(
      mailjetConfigFromEnv({ MAILJET_API_KEY: 'a', MAILJET_SECRET_KEY: 'b', MAILJET_MINUTE_LIST_ID: '9' })?.lists,
    ).toEqual([{ name: 'Minute waitlist', listId: 9 }]);
  });
});

describe('parseRecipients', () => {
  it('reads the dates and treats an epoch date as unset', () => {
    const parsed = parseRecipients({
      Count: 2,
      Total: 2,
      Data: [
        { SubscribedAt: '2026-12-20T01:00:00Z', UnsubscribedAt: '', IsUnsubscribed: false },
        { SubscribedAt: '1970-01-01T00:00:00Z', UnsubscribedAt: '2026-12-21T01:00:00Z', IsUnsubscribed: true },
      ],
    });
    expect(parsed?.total).toBe(2);
    expect(parsed?.rows).toEqual([
      { subscribedAt: Date.parse('2026-12-20T01:00:00Z'), unsubscribedAt: null, isUnsubscribed: false },
      { subscribedAt: null, unsubscribedAt: Date.parse('2026-12-21T01:00:00Z'), isUnsubscribed: true },
    ]);
  });

  it('returns null on malformed data', () => {
    expect(parseRecipients({})).toBeNull();
    expect(parseRecipients(null)).toBeNull();
  });
});

describe('summariseList', () => {
  const rows: Recipient[] = [
    { subscribedAt: daysAgo(60), unsubscribedAt: null, isUnsubscribed: false },
    { subscribedAt: daysAgo(3), unsubscribedAt: null, isUnsubscribed: false },
    { subscribedAt: daysAgo(40), unsubscribedAt: daysAgo(2), isUnsubscribed: true },
    { subscribedAt: daysAgo(20), unsubscribedAt: daysAgo(10), isUnsubscribed: true },
    { subscribedAt: null, unsubscribedAt: null, isUnsubscribed: false },
  ];

  it('counts current subscribers and this week’s joins and leaves', () => {
    const summary = summariseList('The Treasury Block', rows, NOW);
    expect(summary.subscribers).toBe(3);
    expect(summary.joined7d).toBe(1);
    expect(summary.left7d).toBe(1);
  });

  it('rebuilds the last 30 days, ending at today’s count', () => {
    const { daily } = summariseList('The Treasury Block', rows, NOW);
    expect(daily).toHaveLength(30);
    // 29 days ago: the 60-day and 40-day rows plus the undated one.
    expect(daily[0]).toBe(3);
    // 15 days ago the 20-day row had joined and not yet left.
    expect(daily[14]).toBe(4);
    expect(daily.at(-1)).toBe(3);
  });
});

describe('getMailjetSubscribers', () => {
  const cfg = { apiKey: 'key', secretKey: 'secret', lists: [{ name: 'The Treasury Block', listId: 7 }] };

  it('only ever reads listrecipient, with basic auth, filtered to the list', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ Total: 1, Data: [{ SubscribedAt: '2026-12-22T00:00:00Z', IsUnsubscribed: false }] }),
        ),
    );
    const result = await getMailjetSubscribers(cfg, NOW, fetchImpl);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    const u = new URL(url);
    expect(`${u.origin}${u.pathname}`).toBe('https://api.mailjet.com/v3/REST/listrecipient');
    expect(u.searchParams.get('ContactsList')).toBe('7');
    expect(init.method).toBe('GET');
    expect((init.headers as Record<string, string>).Authorization).toBe(
      `Basic ${Buffer.from('key:secret').toString('base64')}`,
    );
    expect(result).toEqual([expect.objectContaining({ name: 'The Treasury Block', subscribers: 1, joined7d: 1 })]);
  });

  it('pages until a short page comes back', async () => {
    const full = { Total: 1500, Data: Array.from({ length: 1000 }, () => ({ IsUnsubscribed: false })) };
    const rest = { Total: 1500, Data: Array.from({ length: 500 }, () => ({ IsUnsubscribed: false })) };
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(full)))
      .mockResolvedValueOnce(new Response(JSON.stringify(rest)));
    const result = await getMailjetSubscribers(cfg, NOW, fetchImpl);

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(new URL(fetchImpl.mock.calls[1]![0] as string).searchParams.get('Offset')).toBe('1000');
    expect(result?.[0]?.subscribers).toBe(1500);
  });

  it('returns null when Mailjet refuses the read', async () => {
    const fetchImpl = vi.fn(async () => new Response('unauthorised', { status: 401 }));
    expect(await getMailjetSubscribers(cfg, NOW, fetchImpl)).toBeNull();
  });

  it('returns null without calling Mailjet when not configured', async () => {
    const fetchImpl = vi.fn();
    expect(await getMailjetSubscribers(null, NOW, fetchImpl)).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
