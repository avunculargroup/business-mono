'use server';

import { parseFeedback } from '@/lib/feedback';
import { getClientRepositories } from '@/lib/repositories';

/**
 * Record a feedback tap. The fourth write in the app, and like the other
 * three it cannot carry a sentence: `parseFeedback` refuses anything that is
 * not a member of a closed list, and the table checks the same lists.
 *
 * Returns whether it was recorded, so the tap can say so honestly. Never
 * throws: a failed feedback tap is a missing row, never a broken page.
 */
export async function recordFeedback(input: unknown): Promise<{ ok: boolean }> {
  const feedback = parseFeedback(input);
  if (!feedback) return { ok: false };

  try {
    const repositories = await getClientRepositories();
    if (!repositories) return { ok: false };
    await repositories.writes.recordFeedback(feedback);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}
