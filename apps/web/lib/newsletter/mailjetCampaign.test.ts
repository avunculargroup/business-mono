import { describe, it, expect, vi } from 'vitest';
import {
  campaignState,
  cancelSchedule,
  dateToZonedLocal,
  getCampaign,
  nextTuesdayMorning,
  parseTestAddresses,
  scheduleCampaign,
  sendCampaign,
  sendTest,
  zonedLocalToDate,
  MailjetCampaignError,
} from './mailjetCampaign';

const keys = { apiKey: 'k', secretKey: 's' };

function fakeFetch(responses: Record<string, unknown>) {
  const calls: Array<{ method: string; url: string; body?: unknown }> = [];
  const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
    const method = init.method ?? 'GET';
    calls.push({ method, url, body: init.body ? JSON.parse(String(init.body)) : undefined });
    const key = `${method} ${url.replace('https://api.mailjet.com/v3/REST', '')}`;
    if (!(key in responses)) return new Response(JSON.stringify({ ErrorMessage: 'not found' }), { status: 404 });
    return new Response(JSON.stringify(responses[key] ?? {}), { status: 200 });
  });
  return { fetchImpl, calls };
}

describe('campaignState', () => {
  it('reads Mailjet draft statuses', () => {
    expect(campaignState(0)).toBe('draft');
    expect(campaignState('1')).toBe('scheduled');
    expect(campaignState(2)).toBe('sent');
    expect(campaignState(-1)).toBe('other');
  });
});

describe('getCampaign', () => {
  it('reads the draft, its list size and the schedule', async () => {
    const { fetchImpl, calls } = fakeFetch({
      'GET /campaigndraft/42': { Data: [{ Status: 1, Subject: 'The Treasury Note', SenderName: 'The Treasury Note', SenderEmail: 'news@btreasury.com.au', ContactsListID: 7 }] },
      'GET /contactslist/7': { Data: [{ Name: 'The Treasury Note', SubscriberCount: 128 }] },
      'GET /campaigndraft/42/schedule': { Data: [{ Date: '2026-12-29T20:00:00Z', Status: 'programmed' }] },
    });
    const summary = await getCampaign(keys, '42', fetchImpl);
    expect(summary).toMatchObject({ state: 'scheduled', listName: 'The Treasury Note', recipients: 128, scheduledFor: '2026-12-29T20:00:00Z' });
    expect(calls.every((c) => c.method === 'GET')).toBe(true);
  });

  it('refuses a draft with no list', async () => {
    const { fetchImpl } = fakeFetch({ 'GET /campaigndraft/42': { Data: [{ Status: 0 }] } });
    await expect(getCampaign(keys, '42', fetchImpl)).rejects.toBeInstanceOf(MailjetCampaignError);
  });

  it('refuses an id that is not a number', async () => {
    const { fetchImpl, calls } = fakeFetch({});
    await expect(getCampaign(keys, '42/send', fetchImpl)).rejects.toBeInstanceOf(MailjetCampaignError);
    expect(calls).toHaveLength(0);
  });
});

describe('the writes', () => {
  it('sends a test only to the given addresses', async () => {
    const { fetchImpl, calls } = fakeFetch({ 'POST /campaigndraft/42/test': {} });
    await sendTest(keys, '42', ['chris@example.com'], fetchImpl);
    expect(calls).toEqual([{ method: 'POST', url: 'https://api.mailjet.com/v3/REST/campaigndraft/42/test', body: { Recipients: [{ Email: 'chris@example.com' }] } }]);
  });

  it('will not send a test to nobody', async () => {
    const { fetchImpl, calls } = fakeFetch({});
    await expect(sendTest(keys, '42', [], fetchImpl)).rejects.toThrow('at least one address');
    expect(calls).toHaveLength(0);
  });

  it('schedules, cancels and sends with one call each', async () => {
    const { fetchImpl, calls } = fakeFetch({
      'POST /campaigndraft/42/schedule': {},
      'DELETE /campaigndraft/42/schedule': {},
      'POST /campaigndraft/42/send': {},
    });
    await scheduleCampaign(keys, '42', '2026-12-29T20:00:00.000Z', fetchImpl);
    await cancelSchedule(keys, '42', fetchImpl);
    await sendCampaign(keys, '42', fetchImpl);
    expect(calls.map((c) => `${c.method} ${c.url.split('/REST')[1]}`)).toEqual([
      'POST /campaigndraft/42/schedule',
      'DELETE /campaigndraft/42/schedule',
      'POST /campaigndraft/42/send',
    ]);
    expect(calls[0]!.body).toEqual({ Date: '2026-12-29T20:00:00.000Z' });
  });

  it("passes on Mailjet's own error message", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ ErrorMessage: 'You need to specify a valid and active sender' }), { status: 400 }));
    await expect(sendCampaign(keys, '42', fetchImpl)).rejects.toThrow('valid and active sender');
  });
});

describe('Melbourne times', () => {
  it('reads a wall-clock time in summer (AEDT, UTC+11)', () => {
    expect(zonedLocalToDate('2026-12-30T07:00')!.toISOString()).toBe('2026-12-29T20:00:00.000Z');
  });

  it('reads a wall-clock time in winter (AEST, UTC+10)', () => {
    expect(zonedLocalToDate('2027-07-06T07:00')!.toISOString()).toBe('2027-07-05T21:00:00.000Z');
  });

  it('round-trips through the field format', () => {
    expect(dateToZonedLocal(new Date('2026-12-29T20:00:00Z'))).toBe('2026-12-30T07:00');
  });

  it('rejects a malformed time', () => {
    expect(zonedLocalToDate('30/12/2026 7am')).toBeNull();
  });

  it('picks the next Tuesday at 7 AM', () => {
    // Saturday 26 Dec 2026, 9 AM in Melbourne.
    expect(nextTuesdayMorning(new Date('2026-12-25T22:00:00Z'))).toBe('2026-12-29T07:00');
    // Tuesday 29 Dec, 6 AM: still this morning.
    expect(nextTuesdayMorning(new Date('2026-12-28T19:00:00Z'))).toBe('2026-12-29T07:00');
    // Tuesday 29 Dec, 8 AM: the week after.
    expect(nextTuesdayMorning(new Date('2026-12-28T21:00:00Z'))).toBe('2027-01-05T07:00');
  });
});

describe('parseTestAddresses', () => {
  it('splits on commas and spaces and drops repeats', () => {
    expect(parseTestAddresses('a@x.com, B@x.com a@x.com')).toEqual({ emails: ['a@x.com', 'b@x.com'] });
  });

  it('names the entry that is not an address', () => {
    expect(parseTestAddresses('a@x.com, carri')).toEqual({ error: '"carri" isn\'t an email address.' });
  });

  it('caps a test at five addresses', () => {
    expect('error' in parseTestAddresses('a@x.co b@x.co c@x.co d@x.co e@x.co f@x.co')).toBe(true);
  });
});

describe('a dropped connection', () => {
  const dropped = () => Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } });

  it('is retried for a read, which then succeeds', async () => {
    const fetchImpl = vi
      .fn()
      .mockRejectedValueOnce(dropped())
      .mockImplementation(async (url: string) =>
        url.endsWith('/contactslist/7')
          ? Response.json({ Data: [{ Name: 'The Treasury Note', SubscriberCount: 3 }] })
          : Response.json({ Data: [{ Status: 0, Subject: 'S', ContactsListID: 7 }] }),
      );
    await expect(getCampaign(keys, '42', fetchImpl)).resolves.toMatchObject({ state: 'draft', recipients: 3 });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('is never retried for a send, and says why it failed', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(dropped());
    const err = await sendCampaign(keys, '42', fetchImpl).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(MailjetCampaignError);
    expect((err as Error).message).toContain('ECONNRESET');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
