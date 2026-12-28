'use server';

import { redirect } from 'next/navigation';
import { mailjetKeysFromEnv } from '@/lib/newsletter/mailjetCampaign';
import { unsubscribeContact } from '@/lib/newsletter/mailjetContacts';
import { readUnsubToken } from '@/lib/newsletter/unsubscribeToken';

/**
 * The Treasury Block's unsubscribe, from the public page a reader's email links
 * to. No sign-in: the signed token is the only key, and it names one address
 * on one list, so it can't take anyone else off. Runs on the page's button,
 * never on opening the link, because mail scanners open links on their own.
 */
export async function unsubscribe(formData: FormData): Promise<void> {
  const token = String(formData.get('t') ?? '');
  const keys = mailjetKeysFromEnv();
  const reader = keys ? readUnsubToken(token, keys.secretKey) : null;
  if (!keys || !reader) redirect(`/unsubscribe?t=${encodeURIComponent(token)}&state=invalid`);
  try {
    await unsubscribeContact(keys, reader.listId, reader.email);
  } catch {
    redirect(`/unsubscribe?t=${encodeURIComponent(token)}&state=failed`);
  }
  redirect(`/unsubscribe?t=${encodeURIComponent(token)}&state=done`);
}
