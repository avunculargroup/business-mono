/**
 * The Treasury Note's Mailjet campaign, once the agents service has made it
 * as a draft: read where it stands, send a test, schedule it, cancel a
 * schedule, or send it now. Server-side only (the keys never reach the
 * browser), and only ever called from a director's own press in HQ's
 * newsletter review: nothing here runs on a schedule or from an agent.
 *
 * Every write names the draft by the id the agents service stored on
 * newsletter_runs.mailjet_draft_id, so HQ can only act on campaigns it made.
 *
 * Env (on the business-mono-web Vercel project, server-side only), the same
 * keys the dashboard's Subscribers card reads:
 *   MAILJET_API_KEY     Mailjet → Account settings → REST API keys
 *   MAILJET_SECRET_KEY  Its secret key
 */

import { UNSUB_TOKEN_PROPERTY, makeUnsubToken } from './unsubscribeToken';

const API = 'https://api.mailjet.com/v3/REST';

export interface MailjetKeys {
  apiKey: string;
  secretKey: string;
}

export function mailjetKeysFromEnv(env: NodeJS.ProcessEnv = process.env): MailjetKeys | null {
  const apiKey = env['MAILJET_API_KEY']?.trim();
  const secretKey = env['MAILJET_SECRET_KEY']?.trim();
  return apiKey && secretKey ? { apiKey, secretKey } : null;
}

export type CampaignState = 'draft' | 'scheduled' | 'sent' | 'other';

export interface CampaignSummary {
  state: CampaignState;
  subject: string;
  senderName: string;
  senderEmail: string;
  listId: number;
  listName: string;
  /** Subscribed contacts on the list right now: who a send would reach. */
  recipients: number;
  /** When a scheduled campaign goes out, ISO 8601, or null. */
  scheduledFor: string | null;
}

export class MailjetCampaignError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'MailjetCampaignError';
  }
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

async function call(
  keys: MailjetKeys,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body: unknown,
  fetchImpl: FetchLike,
): Promise<unknown> {
  const auth = Buffer.from(`${keys.apiKey}:${keys.secretKey}`).toString('base64');
  const res = await fetchImpl(`${API}${path}`, {
    method,
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });
  const raw = await res.text();
  if (!res.ok) {
    let detail = raw.slice(0, 300);
    try {
      const parsed = JSON.parse(raw) as { ErrorMessage?: string };
      if (parsed.ErrorMessage) detail = parsed.ErrorMessage;
    } catch {
      // not JSON; keep the raw snippet
    }
    throw new MailjetCampaignError(`Mailjet said: ${detail || `error ${res.status}`}`, res.status);
  }
  return raw ? JSON.parse(raw) : {};
}

function draftPath(draftId: string): string {
  if (!/^\d+$/.test(draftId)) throw new MailjetCampaignError('That Mailjet draft id is not valid.', 400);
  return `/campaigndraft/${draftId}`;
}

/** Mailjet's draft Status: 0 draft, 1 programmed (scheduled), 2 sent; others (archived, deleted, testing) are "other". */
export function campaignState(status: unknown): CampaignState {
  const n = typeof status === 'string' ? Number(status) : status;
  if (n === 0) return 'draft';
  if (n === 1) return 'scheduled';
  if (n === 2) return 'sent';
  return 'other';
}

type Row = Record<string, unknown>;
const first = (value: unknown): Row => ((value as { Data?: Row[] })?.Data?.[0] ?? {}) as Row;

export async function getCampaign(keys: MailjetKeys, draftId: string, fetchImpl: FetchLike = fetch): Promise<CampaignSummary> {
  const path = draftPath(draftId);
  const draft = first(await call(keys, 'GET', path, undefined, fetchImpl));
  const listId = Number(draft['ContactsListID']);
  if (!Number.isInteger(listId) || listId <= 0) {
    throw new MailjetCampaignError("The Mailjet draft has no contact list, so it can't be sent from HQ.", 400);
  }
  const list = first(await call(keys, 'GET', `/contactslist/${listId}`, undefined, fetchImpl));
  const state = campaignState(draft['Status']);
  let scheduledFor: string | null = null;
  if (state === 'scheduled') {
    const schedule = first(await call(keys, 'GET', `${path}/schedule`, undefined, fetchImpl));
    scheduledFor = typeof schedule['Date'] === 'string' ? schedule['Date'] : null;
  }
  return {
    state,
    subject: String(draft['Subject'] ?? ''),
    senderName: String(draft['SenderName'] ?? draft['Sender'] ?? ''),
    senderEmail: String(draft['SenderEmail'] ?? ''),
    listId,
    listName: String(list['Name'] ?? `List ${listId}`),
    recipients: Number(list['SubscriberCount'] ?? 0),
    scheduledFor,
  };
}

/** Send the draft to these addresses only, as a test. Subscribers get nothing. */
export async function sendTest(
  keys: MailjetKeys,
  draftId: string,
  emails: string[],
  fetchImpl: FetchLike = fetch,
): Promise<void> {
  if (emails.length === 0) throw new MailjetCampaignError('Add at least one address for the test.', 400);
  await call(keys, 'POST', `${draftPath(draftId)}/test`, { Recipients: emails.map((Email) => ({ Email })) }, fetchImpl);
}

/** Schedule the draft to go to its whole list at `at` (ISO 8601 with a zone). */
export async function scheduleCampaign(keys: MailjetKeys, draftId: string, at: string, fetchImpl: FetchLike = fetch): Promise<void> {
  await call(keys, 'POST', `${draftPath(draftId)}/schedule`, { Date: at }, fetchImpl);
}

export async function cancelSchedule(keys: MailjetKeys, draftId: string, fetchImpl: FetchLike = fetch): Promise<void> {
  await call(keys, 'DELETE', `${draftPath(draftId)}/schedule`, undefined, fetchImpl);
}

/** Send the draft to its whole list now. It can't be called back. */
export async function sendCampaign(keys: MailjetKeys, draftId: string, fetchImpl: FetchLike = fetch): Promise<void> {
  await call(keys, 'POST', `${draftPath(draftId)}/send`, {}, fetchImpl);
}

// ── Times ────────────────────────────────────────────────────────────────────
// The schedule field is a wall-clock time in Melbourne, the newsletter's home,
// whatever zone the browser or server is in.

export const SEND_ZONE = 'Australia/Melbourne';

function zoneParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-AU', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    hour: Number(get('hour')),
    minute: Number(get('minute')),
    weekday: get('weekday'),
  };
}

/** "2026-12-30T07:00" read as Melbourne time, as a Date. Null when it isn't that shape. */
export function zonedLocalToDate(local: string, timeZone: string = SEND_ZONE): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
  const wanted = Date.UTC(y, mo - 1, d, h, mi);
  let guess = wanted;
  // Two passes settle the zone's offset, daylight saving included.
  for (let i = 0; i < 2; i++) {
    const p = zoneParts(new Date(guess), timeZone);
    const shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    guess += wanted - shown;
  }
  return new Date(guess);
}

/** A Date as "YYYY-MM-DDTHH:mm" in Melbourne, for a datetime-local field. */
export function dateToZonedLocal(date: Date, timeZone: string = SEND_ZONE): string {
  const p = zoneParts(date, timeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** The next Tuesday at 7 AM Melbourne time after `now`, the newsletter's usual slot. */
export function nextTuesdayMorning(now: Date = new Date(), timeZone: string = SEND_ZONE): string {
  const today = zoneParts(now, timeZone);
  const dow = WEEKDAYS.indexOf(today.weekday);
  let ahead = (2 - dow + 7) % 7;
  if (ahead === 0 && (today.hour > 7 || (today.hour === 7 && today.minute > 0))) ahead = 7;
  const base = new Date(Date.UTC(today.year, today.month - 1, today.day + ahead));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${base.getUTCFullYear()}-${pad(base.getUTCMonth() + 1)}-${pad(base.getUTCDate())}T07:00`;
}

/** "Tue 29 Dec, 7:00 am", in Melbourne time. */
export function sendTimeLabel(date: Date, timeZone: string = SEND_ZONE): string {
  return new Intl.DateTimeFormat('en-AU', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
export const MAX_TEST_ADDRESSES = 5;

/** The test addresses typed in, split on commas, spaces or new lines. Null with a reason when one isn't an address. */
export function parseTestAddresses(input: string): { emails: string[] } | { error: string } {
  const emails = [...new Set(input.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (emails.length === 0) return { error: 'Add at least one address for the test.' };
  const bad = emails.find((e) => !EMAIL.test(e));
  if (bad) return { error: `"${bad}" isn't an email address.` };
  if (emails.length > MAX_TEST_ADDRESSES) return { error: `A test goes to ${MAX_TEST_ADDRESSES} addresses at most.` };
  return { emails };
}

const PAGE = 1000;

/**
 * Give every contact on the list its signed unsubscribe token, the contact
 * property the email's unsubscribe link reads. The agents service does the
 * same when it makes a draft; HQ does it again before a test, schedule or send
 * so readers who joined since get a working link. Sends nothing.
 */
export async function syncUnsubTokens(keys: MailjetKeys, listId: number, fetchImpl: FetchLike = fetch): Promise<number> {
  const meta = (await call(keys, 'GET', `/contactmetadata?Limit=${PAGE}`, undefined, fetchImpl)) as {
    Data?: Array<{ Name?: string }>;
  };
  if (!(meta.Data ?? []).some((m) => m.Name === UNSUB_TOKEN_PROPERTY)) {
    await call(keys, 'POST', '/contactmetadata', { Datatype: 'str', Name: UNSUB_TOKEN_PROPERTY, NameSpace: 'static' }, fetchImpl);
  }
  let set = 0;
  for (let offset = 0; ; offset += PAGE) {
    const page = (await call(keys, 'GET', `/contact?ContactsList=${listId}&Limit=${PAGE}&Offset=${offset}`, undefined, fetchImpl)) as {
      Data?: Array<{ ID?: number; Email?: string }>;
    };
    const contacts = page.Data ?? [];
    for (const c of contacts) {
      if (!c.ID || !c.Email) continue;
      await call(
        keys,
        'PUT',
        `/contactdata/${c.ID}`,
        { Data: [{ Name: UNSUB_TOKEN_PROPERTY, Value: makeUnsubToken(listId, c.Email, keys.secretKey) }] },
        fetchImpl,
      );
      set++;
    }
    if (contacts.length < PAGE) break;
  }
  return set;
}

/** Take one address off the list in Mailjet, as an unsubscribe. */
export async function unsubscribeContact(
  keys: MailjetKeys,
  listId: number,
  email: string,
  fetchImpl: FetchLike = fetch,
): Promise<void> {
  await call(keys, 'POST', `/contactslist/${listId}/managecontact`, { Email: email, Action: 'unsub' }, fetchImpl);
}
