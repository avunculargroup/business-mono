import { describe, it, expect, vi } from 'vitest';
import {
  createCampaignDraft,
  updateCampaignDraftContent,
  syncUnsubTokens,
  mailjetConfigFromEnv,
  missingMailjetSettings,
  MailjetError,
  type MailjetConfig,
} from './mailjet.js';

const cfg: MailjetConfig = {
  apiKey: 'pub',
  secretKey: 'sec',
  listId: 42,
  senderEmail: 'news@btreasury.com.au',
  locale: 'en_US',
};

const input = {
  title: 'The Treasury Note — 5 January 2027',
  subject: 'The Treasury Note — 5 January 2027',
  senderName: 'The Treasury Note',
  html: '<p>hi</p>',
  text: 'hi',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

describe('mailjetConfigFromEnv', () => {
  it('needs the key, the secret and a numeric list id', () => {
    expect(mailjetConfigFromEnv({})).toBeNull();
    expect(mailjetConfigFromEnv({ MAILJET_API_KEY: 'a', MAILJET_SECRET_KEY: 'b', MAILJET_LIST_ID: 'x' })).toBeNull();
    expect(mailjetConfigFromEnv({ MAILJET_API_KEY: 'a', MAILJET_SECRET_KEY: 'b', MAILJET_LIST_ID: '7' })).toEqual({
      apiKey: 'a',
      secretKey: 'b',
      listId: 7,
      senderEmail: 'news@btreasury.com.au',
      senderName: undefined,
      locale: 'en_US',
    });
  });

  it('names what is missing', () => {
    expect(missingMailjetSettings({ MAILJET_API_KEY: 'a' })).toEqual(['MAILJET_SECRET_KEY', 'MAILJET_LIST_ID']);
  });
});

describe('createCampaignDraft', () => {
  it('creates a draft to the list, fills its content, and calls nothing else', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ Count: 1, Data: [{ ID: 987 }], Total: 1 }))
      .mockResolvedValueOnce(jsonResponse({ Count: 1, Data: [{}], Total: 1 }));

    await expect(createCampaignDraft(cfg, input, fetchImpl)).resolves.toEqual({ id: 987 });

    const urls = fetchImpl.mock.calls.map((c) => c[0] as string);
    expect(urls).toEqual([
      'https://api.mailjet.com/v3/REST/campaigndraft',
      'https://api.mailjet.com/v3/REST/campaigndraft/987/detailcontent',
    ]);
    // Never a send, schedule or test.
    expect(urls.some((u) => /\/(send|schedule|test)\b/.test(u))).toBe(false);

    const [, first] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(first.method).toBe('POST');
    expect((first.headers as Record<string, string>)['Authorization']).toBe(
      `Basic ${Buffer.from('pub:sec').toString('base64')}`,
    );
    expect(JSON.parse(first.body as string)).toMatchObject({
      ContactsListID: 42,
      SenderEmail: 'news@btreasury.com.au',
      Sender: 'The Treasury Note',
      Subject: input.subject,
      Locale: 'en_US',
    });
    const [, second] = fetchImpl.mock.calls[1] as [string, RequestInit];
    expect(JSON.parse(second.body as string)).toMatchObject({ 'Html-part': '<p>hi</p>', 'Text-part': 'hi' });
  });

  it("raises Mailjet's own error message", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ ErrorMessage: 'Sender is not validated' }, 400));
    const err = await createCampaignDraft(cfg, input, fetchImpl).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(MailjetError);
    expect((err as MailjetError).status).toBe(400);
    expect((err as Error).message).toContain('Sender is not validated');
  });

  it('fails when Mailjet returns no draft id', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(jsonResponse({ Count: 0, Data: [] }));
    await expect(createCampaignDraft(cfg, input, fetchImpl)).rejects.toThrow(/no id/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe('updateCampaignDraftContent', () => {
  it('reads the draft, then replaces its content, and calls nothing else', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ Data: [{ Status: 0 }] }))
      .mockResolvedValueOnce(jsonResponse({ Data: [{}] }));

    await updateCampaignDraftContent(cfg, '987', { html: '<p>new</p>', text: 'new' }, fetchImpl);

    const calls = fetchImpl.mock.calls.map((c) => `${(c[1] as RequestInit).method} ${c[0] as string}`);
    expect(calls).toEqual([
      'GET https://api.mailjet.com/v3/REST/campaigndraft/987',
      'POST https://api.mailjet.com/v3/REST/campaigndraft/987/detailcontent',
    ]);
    expect((fetchImpl.mock.calls[0]![1] as RequestInit).body).toBeUndefined();
    expect(JSON.parse((fetchImpl.mock.calls[1]![1] as RequestInit).body as string)).toMatchObject({
      'Html-part': '<p>new</p>',
      'Text-part': 'new',
    });
  });

  it('sets a new From name on the draft before its content', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ Data: [{ Status: 0, SenderName: 'The Treasury Note' }] }))
      .mockResolvedValueOnce(jsonResponse({ Data: [{}] }))
      .mockResolvedValueOnce(jsonResponse({ Data: [{}] }));

    await updateCampaignDraftContent(
      cfg,
      '987',
      { html: '<p>new</p>', text: 'new', senderName: 'Bitcoin Treasury Solutions' },
      fetchImpl,
    );

    const calls = fetchImpl.mock.calls.map((c) => `${(c[1] as RequestInit).method} ${c[0] as string}`);
    expect(calls).toEqual([
      'GET https://api.mailjet.com/v3/REST/campaigndraft/987',
      'PUT https://api.mailjet.com/v3/REST/campaigndraft/987',
      'POST https://api.mailjet.com/v3/REST/campaigndraft/987/detailcontent',
    ]);
    expect(JSON.parse((fetchImpl.mock.calls[1]![1] as RequestInit).body as string)).toEqual({
      Sender: 'Bitcoin Treasury Solutions',
      SenderName: 'Bitcoin Treasury Solutions',
    });
  });

  it('retitles a renamed issue: subject and title, only where they differ', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          Data: [{ Status: 0, SenderName: 'Bitcoin Treasury Solutions', Subject: 'The Treasury Note — 26 December 2026', Title: 'Old' }],
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ Data: [{}] }))
      .mockResolvedValueOnce(jsonResponse({ Data: [{}] }));

    await updateCampaignDraftContent(
      cfg,
      '987',
      {
        html: 'x',
        text: 'x',
        senderName: 'Bitcoin Treasury Solutions',
        subject: 'The Treasury Block — 26 December 2026',
        title: 'The Treasury Block — 26 December 2026',
      },
      fetchImpl,
    );
    expect(JSON.parse((fetchImpl.mock.calls[1]![1] as RequestInit).body as string)).toEqual({
      Subject: 'The Treasury Block — 26 December 2026',
      Title: 'The Treasury Block — 26 December 2026',
    });
  });

  it('leaves the From name alone when it already matches', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ Data: [{ Status: 0, SenderName: 'Bitcoin Treasury Solutions' }] }))
      .mockResolvedValueOnce(jsonResponse({ Data: [{}] }));

    await updateCampaignDraftContent(
      cfg,
      '987',
      { html: 'x', text: 'x', senderName: 'Bitcoin Treasury Solutions' },
      fetchImpl,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('moves the draft to the list MAILJET_LIST_ID names now, with nothing else changed', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ Data: [{ Status: 0, SenderName: 'Bitcoin Treasury Solutions', ContactsListID: 7 }] }))
      .mockResolvedValueOnce(jsonResponse({ Data: [{}] }))
      .mockResolvedValueOnce(jsonResponse({ Data: [{}] }));

    await updateCampaignDraftContent(cfg, '987', { html: 'x', text: 'x', senderName: 'Bitcoin Treasury Solutions' }, fetchImpl);

    const calls = fetchImpl.mock.calls.map((c) => `${(c[1] as RequestInit).method} ${c[0] as string}`);
    expect(calls).toEqual([
      'GET https://api.mailjet.com/v3/REST/campaigndraft/987',
      'PUT https://api.mailjet.com/v3/REST/campaigndraft/987',
      'POST https://api.mailjet.com/v3/REST/campaigndraft/987/detailcontent',
    ]);
    expect(JSON.parse((fetchImpl.mock.calls[1]![1] as RequestInit).body as string)).toEqual({ ContactsListID: 42 });
  });

  it('leaves the list alone when it already matches', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ Data: [{ Status: 0, ContactsListID: '42' }] }))
      .mockResolvedValueOnce(jsonResponse({ Data: [{}] }));
    await updateCampaignDraftContent(cfg, '987', { html: 'x', text: 'x' }, fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('leaves a scheduled or sent campaign as it is', async () => {
    for (const Status of [1, 2]) {
      const fetchImpl = vi.fn().mockResolvedValueOnce(jsonResponse({ Data: [{ Status }] }));
      await expect(
        updateCampaignDraftContent(cfg, '987', { html: 'x', text: 'x' }, fetchImpl),
      ).rejects.toBeInstanceOf(MailjetError);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    }
  });
});

describe('syncUnsubTokens', () => {
  it('creates the property once and sets each contact its signed token', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ Data: [{ Name: 'firstname' }] }))
      .mockResolvedValueOnce(jsonResponse({ Data: [{}] }))
      .mockResolvedValueOnce(jsonResponse({ Data: [{ ID: 11, Email: 'a@example.com' }, { ID: 12, Email: 'b@example.com' }] }))
      .mockImplementation(async () => jsonResponse({ Data: [{}] }));

    await expect(syncUnsubTokens(cfg, fetchImpl)).resolves.toBe(2);

    const calls = fetchImpl.mock.calls.map((c) => `${(c[1] as RequestInit).method} ${(c[0] as string).split('/REST')[1]}`);
    expect(calls).toEqual([
      'GET /contactmetadata?Limit=1000',
      'POST /contactmetadata',
      'GET /contact?ContactsList=42&Limit=1000&Offset=0',
      'PUT /contactdata/11',
      'PUT /contactdata/12',
    ]);
    const body = JSON.parse((fetchImpl.mock.calls[3]![1] as RequestInit).body as string);
    expect(body.Data[0].Name).toBe('unsub_token');
    expect(body.Data[0].Value).toMatch(/^[\w-]+\.[\w-]{22}$/);
    expect(calls.some((c) => /\/(send|schedule|test)\b/.test(c))).toBe(false);
  });

  it('does not create the property again', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ Data: [{ Name: 'unsub_token' }] }))
      .mockResolvedValueOnce(jsonResponse({ Data: [] }));
    await expect(syncUnsubTokens(cfg, fetchImpl)).resolves.toBe(0);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

describe('stats reads', () => {
  it('reads counters, link clicks and campaigns with GET only', async () => {
    const { getCampaignCounters, getCampaignLinkClicks, listCampaigns, getListMembers } = await import('./mailjet.js');
    const calls: Array<{ url: string; method: string }> = [];
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, method: String(init.method) });
      if (url.includes('/statcounters')) {
        return jsonResponse({ Data: [{ MessageSentCount: 10, MessageOpenedCount: 4, MessageClickedCount: 2, MessageHardBouncedCount: 1, MessageUnsubscribedCount: 1 }] });
      }
      if (url.includes('/statistics/link-click')) {
        return jsonResponse({ Data: [
          { URL: 'https://a.test', ClickedMessagesCount: 1, ClickedEventsCount: 3 },
          { URL: 'https://b.test', ClickedMessagesCount: 2, ClickedEventsCount: 2 },
        ] });
      }
      if (url.includes('/campaign?')) return jsonResponse({ Data: [{ ID: 5, NewsLetterID: 99, Subject: 's', SendStartAt: '2027-01-05T20:00:00Z' }] });
      if (url.includes('/contact?')) return jsonResponse({ Data: [{ ID: 1, Email: 'A@x.test' }, { ID: 2, Email: 'b@x.test' }] });
      if (url.includes('/listrecipient?')) {
        return jsonResponse({ Data: [
          { ContactID: 1, SubscribedAt: '2027-01-01T00:00:00Z', UnsubscribedAt: '1970-01-01T00:00:00Z', IsUnsubscribed: false },
          { ContactID: 2, SubscribedAt: '', UnsubscribedAt: '2027-01-04T00:00:00Z', IsUnsubscribed: true },
        ] });
      }
      return jsonResponse({}, 404);
    });

    expect(await getCampaignCounters(cfg, 5, fetchImpl)).toMatchObject({ sent: 10, opened: 4, clicked: 2, hardBounced: 1, unsubscribed: 1, spam: 0 });
    expect((await getCampaignLinkClicks(cfg, 5, fetchImpl)).map((l) => l.url)).toEqual(['https://b.test', 'https://a.test']);
    expect(await listCampaigns(cfg, 42, new Date('2027-01-05T00:00:00Z'), fetchImpl)).toEqual([
      { id: 5, newsletterId: 99, subject: 's', sentAt: '2027-01-05T20:00:00Z' },
    ]);
    expect(await getListMembers(cfg, 42, fetchImpl)).toEqual([
      { email: 'a@x.test', subscribedAt: '2027-01-01T00:00:00.000Z', unsubscribedAt: null, isUnsubscribed: false },
      { email: 'b@x.test', subscribedAt: null, unsubscribedAt: '2027-01-04T00:00:00.000Z', isUnsubscribed: true },
    ]);
    expect(calls.every((c) => c.method === 'GET')).toBe(true);
  });
});
