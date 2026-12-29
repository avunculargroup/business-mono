/**
 * Mailjet campaign drafts, for The Treasury Block's hand-off.
 *
 * This module only ever creates a *draft* campaign and fills in its content.
 * It never sends, schedules or tests a campaign: sending stays a person's
 * press, either of Send in Mailjet or of Send test, Schedule or Send now in
 * HQ's newsletter review (apps/web/lib/newsletter/mailjetCampaign.ts). Keep it
 * that way: no agent sends, so there is deliberately no function here that
 * calls /send, /schedule or /test, and the tests assert the only endpoints hit
 * are the ones below: create a draft, fill in its content, read a draft's
 * status so its content and From name are only ever changed while it is still
 * a draft, and give each contact on the list its signed unsubscribe token.
 *
 * Env (all on the agents service in Railway):
 *   MAILJET_API_KEY       Public API key (Mailjet → Account settings → API keys)
 *   MAILJET_SECRET_KEY    Its secret key
 *   MAILJET_LIST_ID       The contact list the newsletter goes to (numeric id)
 *   MAILJET_SENDER_EMAIL  A sender address validated in Mailjet (default news@btreasury.com.au)
 *   MAILJET_SENDER_NAME   Overrides the From name (default: Bitcoin Treasury Solutions,
 *                         the name existing subscribers know; the masthead keeps
 *                         the publication's own name)
 *   MAILJET_LOCALE        Campaign locale (default en_US)
 */

import { UNSUB_TOKEN_PROPERTY, makeUnsubToken } from './unsubscribeToken.js';

/**
 * The From name readers see. Subscribers signed up to Bitcoin Treasury
 * Solutions, so the inbox shows that; the issue itself is The Treasury Block.
 */
export const NEWSLETTER_SENDER_NAME = 'Bitcoin Treasury Solutions';

const API = 'https://api.mailjet.com/v3/REST';

export interface MailjetConfig {
  apiKey: string;
  secretKey: string;
  listId: number;
  senderEmail: string;
  senderName?: string;
  locale: string;
}

/** The Mailjet settings, or null while any required one is missing. */
export function mailjetConfigFromEnv(env: NodeJS.ProcessEnv = process.env): MailjetConfig | null {
  const apiKey = env['MAILJET_API_KEY']?.trim();
  const secretKey = env['MAILJET_SECRET_KEY']?.trim();
  const listId = Number(env['MAILJET_LIST_ID']?.trim());
  if (!apiKey || !secretKey || !Number.isInteger(listId) || listId <= 0) return null;
  return {
    apiKey,
    secretKey,
    listId,
    senderEmail: env['MAILJET_SENDER_EMAIL']?.trim() || 'news@btreasury.com.au',
    senderName: env['MAILJET_SENDER_NAME']?.trim() || undefined,
    locale: env['MAILJET_LOCALE']?.trim() || 'en_US',
  };
}

/** Which Mailjet settings are missing, by env name, for the "not set up yet" email. */
export function missingMailjetSettings(env: NodeJS.ProcessEnv = process.env): string[] {
  const missing: string[] = [];
  if (!env['MAILJET_API_KEY']?.trim()) missing.push('MAILJET_API_KEY');
  if (!env['MAILJET_SECRET_KEY']?.trim()) missing.push('MAILJET_SECRET_KEY');
  const listId = Number(env['MAILJET_LIST_ID']?.trim());
  if (!Number.isInteger(listId) || listId <= 0) missing.push('MAILJET_LIST_ID');
  return missing;
}

export interface CampaignDraftInput {
  /** Internal name in Mailjet's campaign list. */
  title: string;
  subject: string;
  /** From name when MAILJET_SENDER_NAME isn't set (the hand-off passes NEWSLETTER_SENDER_NAME). */
  senderName: string;
  html: string;
  text: string;
}

export class MailjetError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'MailjetError';
  }
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

async function call(
  cfg: MailjetConfig,
  path: string,
  body: unknown,
  fetchImpl: FetchLike,
  method?: 'PUT',
): Promise<unknown> {
  const auth = Buffer.from(`${cfg.apiKey}:${cfg.secretKey}`).toString('base64');
  const res = await fetchImpl(`${API}${path}`, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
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
    throw new MailjetError(`Mailjet ${path} returned ${res.status}: ${detail}`, res.status);
  }
  return raw ? JSON.parse(raw) : {};
}

/**
 * Create a draft campaign addressed to the configured list and fill in its
 * HTML and text. Returns the draft's id. Sends nothing.
 */
export async function createCampaignDraft(
  cfg: MailjetConfig,
  input: CampaignDraftInput,
  fetchImpl: FetchLike = fetch,
): Promise<{ id: number }> {
  const created = (await call(
    cfg,
    '/campaigndraft',
    {
      Locale: cfg.locale,
      Sender: cfg.senderName ?? input.senderName,
      SenderName: cfg.senderName ?? input.senderName,
      SenderEmail: cfg.senderEmail,
      Subject: input.subject,
      ContactsListID: cfg.listId,
      Title: input.title,
    },
    fetchImpl,
  )) as { Data?: Array<{ ID?: number }> };
  const id = created.Data?.[0]?.ID;
  if (!id) throw new MailjetError('Mailjet created the draft but returned no id', 200);

  await call(
    cfg,
    `/campaigndraft/${id}/detailcontent`,
    { Headers: {}, 'Html-part': input.html, 'Text-part': input.text, MJMLContent: '' },
    fetchImpl,
  );
  return { id };
}

/**
 * Replace a draft campaign's HTML and text with a fresh render, for example
 * after the email's design changed, and set its From name when given and
 * different, and its list when MAILJET_LIST_ID names another. Only while Mailjet still shows it as a draft (Status 0): a
 * scheduled or sent campaign is left as it is. Sends nothing.
 */
export async function updateCampaignDraftContent(
  cfg: MailjetConfig,
  id: string | number,
  input: Pick<CampaignDraftInput, 'html' | 'text'> & { senderName?: string; subject?: string; title?: string },
  fetchImpl: FetchLike = fetch,
): Promise<void> {
  const current = (await call(cfg, `/campaigndraft/${id}`, undefined, fetchImpl)) as {
    Data?: Array<{ Status?: number; SenderName?: string; Subject?: string; Title?: string; ContactsListID?: number | string }>;
  };
  const status = current.Data?.[0]?.Status;
  if (status !== 0) {
    throw new MailjetError(
      status === 1 ? 'The campaign is scheduled, so its content was left as it is.' : "The campaign isn't a draft any more, so its content was left as it is.",
      409,
    );
  }
  // The From name, subject and title, only where given and different.
  const draft = current.Data?.[0] ?? {};
  const senderName = cfg.senderName ?? input.senderName;
  const fields: Record<string, string> = {};
  if (senderName && draft.SenderName !== senderName) Object.assign(fields, { Sender: senderName, SenderName: senderName });
  if (input.subject && draft.Subject !== input.subject) fields['Subject'] = input.subject;
  if (input.title && draft.Title !== input.title) fields['Title'] = input.title;
  // The list, when MAILJET_LIST_ID now names another one: a draft made while
  // it named the Dev Testing list (Dec 2026) moves to the real list on its next
  // update. Sends nothing; HQ's Send and Schedule confirms name the list and
  // its size, read live from the draft.
  const draftList = draft.ContactsListID != null ? Number(draft.ContactsListID) : null;
  const fieldsWithList: Record<string, string | number> = { ...fields };
  if (draftList !== null && draftList !== cfg.listId) fieldsWithList['ContactsListID'] = cfg.listId;
  if (Object.keys(fieldsWithList).length > 0) {
    await call(cfg, `/campaigndraft/${id}`, fieldsWithList, fetchImpl, 'PUT');
  }
  await call(
    cfg,
    `/campaigndraft/${id}/detailcontent`,
    { Headers: {}, 'Html-part': input.html, 'Text-part': input.text, MJMLContent: '' },
    fetchImpl,
  );
}

const PAGE = 1000;

/**
 * Give every contact on the list its signed unsubscribe token, as the contact
 * property the email's unsubscribe link reads ([[data:unsub_token:""]]).
 * Creates the property once. Idempotent: a contact's token never changes while
 * the secret key stays the same. Sends nothing. Returns how many it set.
 */
export async function syncUnsubTokens(cfg: MailjetConfig, fetchImpl: FetchLike = fetch): Promise<number> {
  const meta = (await call(cfg, `/contactmetadata?Limit=${PAGE}`, undefined, fetchImpl)) as {
    Data?: Array<{ Name?: string }>;
  };
  if (!(meta.Data ?? []).some((m) => m.Name === UNSUB_TOKEN_PROPERTY)) {
    await call(cfg, '/contactmetadata', { Datatype: 'str', Name: UNSUB_TOKEN_PROPERTY, NameSpace: 'static' }, fetchImpl);
  }
  let set = 0;
  for (let offset = 0; ; offset += PAGE) {
    const page = (await call(
      cfg,
      `/contact?ContactsList=${cfg.listId}&Limit=${PAGE}&Offset=${offset}`,
      undefined,
      fetchImpl,
    )) as { Data?: Array<{ ID?: number; Email?: string }> };
    const contacts = page.Data ?? [];
    for (const c of contacts) {
      if (!c.ID || !c.Email) continue;
      await call(
        cfg,
        `/contactdata/${c.ID}`,
        { Data: [{ Name: UNSUB_TOKEN_PROPERTY, Value: makeUnsubToken(cfg.listId, c.Email, cfg.secretKey) }] },
        fetchImpl,
        'PUT',
      );
      set++;
    }
    if (contacts.length < PAGE) break;
  }
  return set;
}

// ── Reading how a sent issue did, and who is on the list ─────────────────────
// Read-only: every call below is a GET. They send, schedule and change nothing.

export interface CampaignDraftInfo {
  id: number;
  status: number;
  listId: number | null;
  subject: string;
  /** Deprecated in Mailjet and often 0, so only a fallback. */
  campaignId: number | null;
  deliveredAt: string | null;
}

function num(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** The draft as Mailjet holds it now. */
export async function getCampaignDraft(cfg: MailjetConfig, draftId: number, fetchImpl: FetchLike = fetch): Promise<CampaignDraftInfo> {
  const res = (await call(cfg, `/campaigndraft/${draftId}`, undefined, fetchImpl)) as { Data?: Record<string, unknown>[] };
  const d = res.Data?.[0] ?? {};
  return {
    id: draftId,
    status: Number(d['Status'] ?? 0),
    listId: num(d['ContactsListID']),
    subject: String(d['Subject'] ?? ''),
    campaignId: num(d['CampaignID']),
    deliveredAt: typeof d['DeliveredAt'] === 'string' && d['DeliveredAt'] ? String(d['DeliveredAt']) : null,
  };
}

export interface CampaignSummary {
  id: number;
  newsletterId: number | null;
  subject: string;
  sentAt: string | null;
}

/** Campaigns sent to a list since a time. */
export async function listCampaigns(
  cfg: MailjetConfig,
  listId: number,
  since: Date,
  fetchImpl: FetchLike = fetch,
): Promise<CampaignSummary[]> {
  const fromTs = Math.floor(since.getTime() / 1000);
  const res = (await call(cfg, `/campaign?ContactsListID=${listId}&FromTS=${fromTs}&Limit=100`, undefined, fetchImpl)) as {
    Data?: Record<string, unknown>[];
  };
  return (res.Data ?? [])
    .map((c) => ({
      id: num(c['ID']) ?? 0,
      newsletterId: num(c['NewsLetterID']),
      subject: String(c['Subject'] ?? ''),
      sentAt: typeof c['SendStartAt'] === 'string' && c['SendStartAt'] ? String(c['SendStartAt']) : typeof c['CreatedAt'] === 'string' ? String(c['CreatedAt']) : null,
    }))
    .filter((c) => c.id > 0);
}

export interface CampaignCounters {
  sent: number;
  opened: number;
  clicked: number;
  hardBounced: number;
  softBounced: number;
  blocked: number;
  spam: number;
  unsubscribed: number;
}

/** Lifetime counts for one sent campaign, each person once (message based). */
export async function getCampaignCounters(cfg: MailjetConfig, campaignId: number, fetchImpl: FetchLike = fetch): Promise<CampaignCounters> {
  const res = (await call(
    cfg,
    `/statcounters?SourceID=${campaignId}&CounterSource=Campaign&CounterTiming=Message&CounterResolution=Lifetime`,
    undefined,
    fetchImpl,
  )) as { Data?: Record<string, unknown>[] };
  const d = res.Data?.[0] ?? {};
  const n = (k: string) => Math.max(0, Math.trunc(Number(d[k] ?? 0)) || 0);
  return {
    sent: n('MessageSentCount'),
    opened: n('MessageOpenedCount'),
    clicked: n('MessageClickedCount'),
    hardBounced: n('MessageHardBouncedCount'),
    softBounced: n('MessageSoftBouncedCount'),
    blocked: n('MessageBlockedCount'),
    spam: n('MessageSpamCount'),
    unsubscribed: n('MessageUnsubscribedCount'),
  };
}

export interface LinkClicks {
  url: string;
  /** Different people who clicked it. */
  people: number;
  clicks: number;
}

/** Clicks on each link of a sent campaign, most clicked first. */
export async function getCampaignLinkClicks(cfg: MailjetConfig, campaignId: number, fetchImpl: FetchLike = fetch): Promise<LinkClicks[]> {
  const res = (await call(cfg, `/statistics/link-click?CampaignId=${campaignId}`, undefined, fetchImpl)) as {
    Data?: Record<string, unknown>[];
  };
  return (res.Data ?? [])
    .map((l) => ({
      url: String(l['URL'] ?? ''),
      people: Math.max(0, Number(l['ClickedMessagesCount'] ?? 0) || 0),
      clicks: Math.max(0, Number(l['ClickedEventsCount'] ?? 0) || 0),
    }))
    .filter((l) => l.url !== '')
    .sort((a, b) => b.people - a.people || b.clicks - a.clicks);
}

/** A list's name, for telling a test list from the real one. */
export async function getListName(cfg: MailjetConfig, listId: number, fetchImpl: FetchLike = fetch): Promise<string | null> {
  const res = (await call(cfg, `/contactslist/${listId}`, undefined, fetchImpl)) as { Data?: Array<{ Name?: string }> };
  return res.Data?.[0]?.Name ?? null;
}

export interface ListMember {
  email: string;
  subscribedAt: string | null;
  unsubscribedAt: string | null;
  isUnsubscribed: boolean;
}

/** Mailjet writes an unset date as the epoch. */
function mailjetTime(value: unknown): string | null {
  if (typeof value !== 'string' || value === '') return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) || ms <= 0 ? null : new Date(ms).toISOString();
}

const LIST_PAGE = 1000;
const LIST_MAX_PAGES = 20;

/** Everyone on a list with when they joined and left, by email. */
export async function getListMembers(cfg: MailjetConfig, listId: number, fetchImpl: FetchLike = fetch): Promise<ListMember[]> {
  const emails = new Map<number, string>();
  for (let page = 0; page < LIST_MAX_PAGES; page++) {
    const res = (await call(cfg, `/contact?ContactsList=${listId}&Limit=${LIST_PAGE}&Offset=${page * LIST_PAGE}`, undefined, fetchImpl)) as {
      Data?: Array<{ ID?: number; Email?: string }>;
    };
    const rows = res.Data ?? [];
    for (const c of rows) if (c.ID && c.Email) emails.set(c.ID, c.Email.toLowerCase());
    if (rows.length < LIST_PAGE) break;
  }
  const members: ListMember[] = [];
  for (let page = 0; page < LIST_MAX_PAGES; page++) {
    const res = (await call(cfg, `/listrecipient?ContactsList=${listId}&Limit=${LIST_PAGE}&Offset=${page * LIST_PAGE}`, undefined, fetchImpl)) as {
      Data?: Record<string, unknown>[];
    };
    const rows = res.Data ?? [];
    for (const r of rows) {
      const email = emails.get(Number(r['ContactID']));
      if (!email) continue;
      members.push({
        email,
        subscribedAt: mailjetTime(r['SubscribedAt']),
        unsubscribedAt: mailjetTime(r['UnsubscribedAt']),
        isUnsubscribed: r['IsUnsubscribed'] === true,
      });
    }
    if (rows.length < LIST_PAGE) break;
  }
  return members;
}
