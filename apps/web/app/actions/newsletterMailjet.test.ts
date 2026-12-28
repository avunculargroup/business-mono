import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { revalidatePath } = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath }));

// A newsletter_runs row and a record of the updates written to it.
let row: Record<string, unknown> | null;
let updates: Array<Record<string, unknown>>;
let authed: boolean;

const supabase = {
  from: () => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: null }) }) }),
    update: (values: Record<string, unknown>) => ({
      eq: async () => {
        updates.push(values);
        return { error: null };
      },
    }),
  }),
};

vi.mock('@/lib/action', () => ({
  getAuthedClient: vi.fn(async () =>
    authed ? { ok: true, supabase, user: { id: 'director-1', email: 'chris@example.com' } } : { ok: false, error: 'You need to be signed in to do that.' },
  ),
}));

import {
  cancelMailjetSchedule,
  loadMailjetCampaign,
  requestMailjetDraftUpdate,
  scheduleMailjetCampaign,
  sendMailjetCampaign,
  sendMailjetTest,
} from './newsletterMailjet';

// Mailjet, faked: the draft's status and list size, and every call made.
let draftStatus: number;
let subscribers: number;
let calls: string[];

beforeEach(() => {
  row = { workflow_run_id: 'run-1', status: 'completed', mailjet_draft_id: '42', mailjet_sent_at: null };
  updates = [];
  authed = true;
  draftStatus = 0;
  subscribers = 128;
  calls = [];
  vi.stubEnv('MAILJET_API_KEY', 'k');
  vi.stubEnv('MAILJET_SECRET_KEY', 's');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      if (url.startsWith('https://mempool.space/')) {
        calls.push('GET mempool tip');
        return new Response('929412');
      }
      const path = url.split('/REST')[1]!;
      calls.push(`${init.method} ${path}`);
      if (path === '/campaigndraft/42' && init.method === 'GET') {
        return Response.json({ Data: [{ Status: draftStatus, Subject: 'The Treasury Note', ContactsListID: 7 }] });
      }
      if (path.startsWith('/contactmetadata')) return Response.json({ Data: [{ Name: 'unsub_token' }] });
      if (path.startsWith('/contact?ContactsList=7')) return Response.json({ Data: [{ ID: 1, Email: 'reader@example.com' }] });
      if (path === '/contactslist/7') return Response.json({ Data: [{ Name: 'The Treasury Note', SubscriberCount: subscribers }] });
      if (path === '/campaigndraft/42/detailcontent' && init.method === 'GET') {
        return Response.json({ Data: [{ 'Html-part': '<div>Block 929,000 · 26 December 2026</div>', 'Text-part': 'Block 929,000 · 26 December 2026' }] });
      }
      if (path === '/campaigndraft/42/schedule' && init.method === 'GET') return Response.json({ Data: [{ Date: '2026-12-28T20:00:00Z' }] });
      return Response.json({});
    }),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const writes = () => calls.filter((c) => !c.startsWith('GET'));

describe('loadMailjetCampaign', () => {
  it('reads the campaign and writes nothing to Mailjet', async () => {
    const result = await loadMailjetCampaign('run-1');
    expect(result).toMatchObject({ success: true, campaign: { state: 'draft', recipients: 128, listName: 'The Treasury Note' } });
    expect(writes()).toEqual([]);
  });

  it('says so when HQ has no Mailjet keys', async () => {
    vi.stubEnv('MAILJET_API_KEY', '');
    const result = await loadMailjetCampaign('run-1');
    expect(result).toEqual({ error: expect.stringContaining("isn't connected to Mailjet") });
    expect(calls).toEqual([]);
  });

  it('needs a signed-in director', async () => {
    authed = false;
    expect(await loadMailjetCampaign('run-1')).toEqual({ error: 'You need to be signed in to do that.' });
    expect(calls).toEqual([]);
  });

  it('notes a scheduled campaign that has since gone out', async () => {
    draftStatus = 2;
    await loadMailjetCampaign('run-1');
    expect(updates[0]).toHaveProperty('mailjet_sent_at');
  });
});

describe('sendMailjetTest', () => {
  it('sends the test to the typed addresses only', async () => {
    const result = await sendMailjetTest('run-1', 'chris@example.com, carri@example.com');
    expect(result).toEqual({ success: true, emails: ['chris@example.com', 'carri@example.com'] });
    expect(writes()).toEqual(['PUT /contactdata/1', 'POST /campaigndraft/42/test']);
    expect(updates[0]).toMatchObject({ mailjet_test_recipients: ['chris@example.com', 'carri@example.com'] });
  });

  it('sends nothing when an address is wrong', async () => {
    const result = await sendMailjetTest('run-1', 'chris@example.com, carri');
    expect(result).toEqual({ error: '"carri" isn\'t an email address.' });
    expect(calls).toEqual([]);
  });

  it('sends nothing for a run with no Mailjet draft', async () => {
    row = { ...row, mailjet_draft_id: null };
    expect(await sendMailjetTest('run-1', 'chris@example.com')).toEqual({ error: "This issue isn't in Mailjet yet." });
    expect(calls).toEqual([]);
  });
});

describe('sendMailjetCampaign', () => {
  it('sends when the list is the size the director confirmed', async () => {
    expect(await sendMailjetCampaign('run-1', 128)).toEqual({ success: true });
    // The masthead's block height is set to the height now, then it goes.
    expect(writes()).toEqual(['PUT /contactdata/1', 'POST /campaigndraft/42/detailcontent', 'POST /campaigndraft/42/send']);
    expect(updates[0]).toMatchObject({ mailjet_sent_by: 'director-1', mailjet_recipient_count: 128 });
  });

  it('stops when the list has changed size since the confirm', async () => {
    subscribers = 140;
    const result = await sendMailjetCampaign('run-1', 128);
    expect(result).toEqual({ error: expect.stringContaining('now has 140 subscribers') });
    expect(writes()).toEqual([]);
  });

  it('will not send an issue that has already gone', async () => {
    draftStatus = 2;
    expect(await sendMailjetCampaign('run-1', 128)).toEqual({ error: 'This issue has already been sent.' });
    expect(writes()).toEqual([]);
  });

  it('will not send an issue that is scheduled', async () => {
    draftStatus = 1;
    expect(await sendMailjetCampaign('run-1', 128)).toEqual({ error: expect.stringContaining('already scheduled') });
    expect(writes()).toEqual([]);
  });

  it('will not send to an empty list', async () => {
    subscribers = 0;
    expect(await sendMailjetCampaign('run-1', 0)).toEqual({ error: expect.stringContaining('no subscribers') });
    expect(writes()).toEqual([]);
  });
});

describe('scheduleMailjetCampaign', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-25T22:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('schedules at the Melbourne time picked', async () => {
    const result = await scheduleMailjetCampaign('run-1', '2026-12-29T07:00', 128);
    expect(result).toEqual({ success: true, at: '2026-12-28T20:00:00.000Z' });
    expect(writes()).toEqual(['PUT /contactdata/1', 'POST /campaigndraft/42/detailcontent', 'POST /campaigndraft/42/schedule']);
  });

  it('refuses a time in the past', async () => {
    const result = await scheduleMailjetCampaign('run-1', '2026-12-26T08:00', 128);
    expect(result).toEqual({ error: expect.stringContaining('five minutes from now') });
    expect(calls).toEqual([]);
  });

  it('stops when the list has changed size since the confirm', async () => {
    subscribers = 127;
    expect(await scheduleMailjetCampaign('run-1', '2026-12-29T07:00', 128)).toEqual({ error: expect.stringContaining('now has 127') });
    expect(writes()).toEqual([]);
  });
});

describe('cancelMailjetSchedule', () => {
  it('cancels a scheduled campaign', async () => {
    draftStatus = 1;
    expect(await cancelMailjetSchedule('run-1')).toEqual({ success: true });
    expect(writes()).toEqual(['DELETE /campaigndraft/42/schedule']);
    expect(updates[0]).toEqual({ mailjet_scheduled_for: null });
  });

  it('does nothing to a campaign that is not scheduled', async () => {
    expect(await cancelMailjetSchedule('run-1')).toEqual({ error: "This issue isn't scheduled." });
    expect(writes()).toEqual([]);
  });
});

describe('requestMailjetDraftUpdate', () => {
  it('asks the agents to re-render a draft, after reading it from Mailjet', async () => {
    await expect(requestMailjetDraftUpdate('run-1')).resolves.toEqual({ success: true });
    expect(calls).toEqual(['GET /campaigndraft/42', 'GET /contactslist/7']);
    expect(updates).toEqual([{ mailjet_draft_requested_at: expect.any(String), mailjet_handoff_error: null }]);
  });

  it('leaves a scheduled campaign as it is', async () => {
    draftStatus = 1;
    await expect(requestMailjetDraftUpdate('run-1')).resolves.toEqual({ error: expect.stringMatching(/Only a draft/) });
    expect(updates).toEqual([]);
  });
});
