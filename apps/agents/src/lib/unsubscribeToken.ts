import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * The Treasury Block's own unsubscribe links (The Treasury Note until 28 Dec
 * 2026; the signing prefix keeps the old name, so links already sent work). Each reader's link carries a
 * token naming the list and their address, signed with the Mailjet secret key
 * (which HQ and the agents service both hold), so nobody can unsubscribe
 * someone else by changing the link. Mailjet fills it in per reader from the
 * contact property below, which the agents and HQ set before each draft, test,
 * schedule and send.
 *
 * Twin files: apps/agents/src/lib/unsubscribeToken.ts and
 * apps/web/lib/newsletter/unsubscribeToken.ts must stay identical; both test
 * the same fixed token.
 */

export const UNSUB_TOKEN_PROPERTY = 'unsub_token';

const b64url = (buf: Buffer) => buf.toString('base64url');

function signature(payload: string, secret: string): string {
  return b64url(createHmac('sha256', secret).update(`treasury-note-unsub:${payload}`).digest()).slice(0, 22);
}

/** The token for one reader on one list. */
export function makeUnsubToken(listId: number, email: string, secret: string): string {
  const payload = b64url(Buffer.from(`${listId}\n${email.trim().toLowerCase()}`, 'utf8'));
  return `${payload}.${signature(payload, secret)}`;
}

/** The list and address a token names, or null if it is missing, altered or not ours. */
export function readUnsubToken(token: string | null | undefined, secret: string): { listId: number; email: string } | null {
  if (!token) return null;
  const [payload, sig] = token.trim().split('.');
  if (!payload || !sig) return null;
  const expected = Buffer.from(signature(payload, secret));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const [list, email] = Buffer.from(payload, 'base64url').toString('utf8').split('\n');
  const listId = Number(list);
  if (!Number.isInteger(listId) || listId <= 0 || !email || !email.includes('@')) return null;
  return { listId, email };
}
