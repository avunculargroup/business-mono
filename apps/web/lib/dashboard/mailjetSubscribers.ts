/**
 * Subscriber counts and recent changes for BTS's Mailjet lists, read-only.
 *
 * Two lists: The Treasury Block (the free weekly newsletter) and the Minute
 * waitlist the public site signs people up to. This module only ever calls
 * GET /listrecipient — it never creates, edits, sends or schedules anything.
 *
 * Nothing is stored. Each recipient row carries `SubscribedAt` and
 * `UnsubscribedAt`, so the last 30 days of the list's size can be rebuilt from
 * one read. A contact deleted from Mailjet outright drops out of that history,
 * which only matters for figures this small if someone is cleaning the list.
 *
 * Env (on the business-mono-web Vercel project, server-side only):
 *   MAILJET_API_KEY         Mailjet → Account settings → REST API keys
 *   MAILJET_SECRET_KEY      Its secret key
 *   MAILJET_LIST_ID         The Treasury Block's list (same name the agents service uses)
 *   MAILJET_MINUTE_LIST_ID  The Minute waitlist (same name the public site uses)
 */

const API = 'https://api.mailjet.com/v3/REST/listrecipient';
const DAY_MS = 24 * 60 * 60 * 1000;
const PAGE = 1000;
/** 10,000 recipients per list. Far past today's lists; a bound so a bad loop can't hang the dashboard. */
const MAX_PAGES = 10;

export interface MailjetListConfig {
  name: string;
  listId: number;
}

export interface MailjetConfig {
  apiKey: string;
  secretKey: string;
  lists: MailjetListConfig[];
}

export interface Recipient {
  subscribedAt: number | null;
  unsubscribedAt: number | null;
  isUnsubscribed: boolean;
}

export interface ListSummary {
  name: string;
  /** Subscribed now. */
  subscribers: number;
  /** Joined in the last 7 days and still subscribed. */
  joined7d: number;
  /** Unsubscribed in the last 7 days. */
  left7d: number;
  /** Subscribed count at the end of each of the last 30 days, oldest first. */
  daily: number[];
}

function listId(value: string | undefined): number | null {
  const id = Number(value?.trim());
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** Null until the keys are set. Lists without an id are left off rather than failing the card. */
export function mailjetConfigFromEnv(env: Readonly<Record<string, string | undefined>> = process.env): MailjetConfig | null {
  const apiKey = env['MAILJET_API_KEY']?.trim();
  const secretKey = env['MAILJET_SECRET_KEY']?.trim();
  if (!apiKey || !secretKey) return null;
  const lists: MailjetListConfig[] = [];
  const note = listId(env['MAILJET_LIST_ID']);
  if (note) lists.push({ name: 'The Treasury Block', listId: note });
  const minute = listId(env['MAILJET_MINUTE_LIST_ID']);
  if (minute) lists.push({ name: 'Minute waitlist', listId: minute });
  if (lists.length === 0) return null;
  return { apiKey, secretKey, lists };
}

function time(value: unknown): number | null {
  if (typeof value !== 'string' || value === '') return null;
  const ms = Date.parse(value);
  // Mailjet writes an unset date as the epoch, not as null.
  return Number.isNaN(ms) || ms <= 0 ? null : ms;
}

/** Parse one page of `listrecipient`. Null on malformed data. */
export function parseRecipients(json: unknown): { rows: Recipient[]; total: number } | null {
  const body = json as { Data?: unknown; Total?: unknown } | null;
  if (!Array.isArray(body?.Data)) return null;
  const rows = (body.Data as Record<string, unknown>[]).map((row) => ({
    subscribedAt: time(row['SubscribedAt']),
    unsubscribedAt: time(row['UnsubscribedAt']),
    isUnsubscribed: row['IsUnsubscribed'] === true,
  }));
  const total = typeof body.Total === 'number' ? body.Total : rows.length;
  return { rows, total };
}

/**
 * Was this recipient subscribed at `at`? A row with no subscribe date was
 * imported or added by hand, so it counts from the start of the window.
 */
function subscribedAt(r: Recipient, at: number): boolean {
  if (r.subscribedAt !== null && r.subscribedAt > at) return false;
  if (!r.isUnsubscribed) return true;
  return r.unsubscribedAt !== null && r.unsubscribedAt > at;
}

export function summariseList(name: string, rows: readonly Recipient[], now: Date): ListSummary {
  const t = now.getTime();
  const weekAgo = t - 7 * DAY_MS;
  return {
    name,
    subscribers: rows.filter((r) => !r.isUnsubscribed).length,
    joined7d: rows.filter((r) => !r.isUnsubscribed && r.subscribedAt !== null && r.subscribedAt > weekAgo).length,
    left7d: rows.filter((r) => r.isUnsubscribed && r.unsubscribedAt !== null && r.unsubscribedAt > weekAgo).length,
    daily: Array.from({ length: 30 }, (_, i) => {
      const at = t - (29 - i) * DAY_MS;
      return rows.filter((r) => subscribedAt(r, at)).length;
    }),
  };
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

function logFailure(reason: string): void {
  if (process.env.NODE_ENV !== 'test') {
    console.warn(`[mailjetSubscribers] unavailable — ${reason}`);
  }
}

async function readList(cfg: MailjetConfig, list: MailjetListConfig, fetchImpl: FetchLike): Promise<Recipient[]> {
  const auth = Buffer.from(`${cfg.apiKey}:${cfg.secretKey}`).toString('base64');
  const rows: Recipient[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const url = new URL(API);
    url.searchParams.set('ContactsList', String(list.listId));
    url.searchParams.set('Limit', String(PAGE));
    url.searchParams.set('Offset', String(page * PAGE));

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetchImpl(url.toString(), {
        method: 'GET',
        headers: { Authorization: `Basic ${auth}` },
        signal: controller.signal,
        next: { revalidate: 900 },
      } as RequestInit);
      if (!res.ok) throw new Error(`Mailjet HTTP ${res.status} for list ${list.listId}`);
      const parsed = parseRecipients(await res.json());
      if (!parsed) throw new Error(`malformed Mailjet response for list ${list.listId}`);
      rows.push(...parsed.rows);
      if (parsed.rows.length < PAGE || rows.length >= parsed.total) return rows;
    } finally {
      clearTimeout(timeout);
    }
  }
  return rows;
}

/** One summary per configured list. Null (and a logged reason) on any failure. */
export async function getMailjetSubscribers(
  cfg: MailjetConfig | null = mailjetConfigFromEnv(),
  now: Date = new Date(),
  fetchImpl: FetchLike = fetch,
): Promise<ListSummary[] | null> {
  if (!cfg) return null;
  try {
    const lists = await Promise.all(cfg.lists.map((list) => readList(cfg, list, fetchImpl)));
    return lists.map((rows, i) => summariseList(cfg.lists[i]!.name, rows, now));
  } catch (err) {
    logFailure(err instanceof Error ? err.message : String(err));
    return null;
  }
}
