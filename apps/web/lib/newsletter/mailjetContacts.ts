import { call, type FetchLike, type MailjetKeys } from './mailjetCampaign';
import { UNSUB_TOKEN_PROPERTY, makeUnsubToken } from './unsubscribeToken';

// Mailjet contact work for The Treasury Block's own unsubscribe links. Kept
// apart from mailjetCampaign.ts because that file's time helpers are used in
// the browser, and the tokens need node:crypto.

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
