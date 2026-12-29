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
