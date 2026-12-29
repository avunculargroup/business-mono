'use server';

import { revalidatePath } from 'next/cache';
import { getAuthedClient } from '@/lib/action';
import { humanizeError } from '@/lib/errors';
import { FEEDBACK_STATUSES, type FeedbackStatus } from '@/lib/clients/feedback';

/**
 * Move a Minute feedback row through new, looked at, fixed and logged for
 * review. Team members only, by the table's RLS; subscribers have no update
 * on it at all.
 */
export async function setClientFeedbackStatus(id: string, status: FeedbackStatus) {
  if (!FEEDBACK_STATUSES.includes(status)) return { error: 'Unknown status.' };

  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };

  const { error } = await auth.supabase
    .from('client_feedback')
    .update({ status, status_changed_at: new Date().toISOString() })
    .eq('id', id);

  if (error) return { error: humanizeError(error) };

  revalidatePath('/clients/feedback');
  return { success: true };
}
