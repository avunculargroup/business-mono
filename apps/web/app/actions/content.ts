'use server';

import { getAuthedRepositories } from '@/lib/action';
import { resolveReadContext } from '@platform/data-supabase';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { humanizeError } from '@/lib/errors';
import type { ContentStatus } from '@platform/shared';
import type { ContentOwnership } from '@platform/data';
import { canActOn, ownerRefusal } from '@/lib/content/ownership';

const contentSchema = z.object({
  title: z.string().min(1, 'Title is required'),
  type: z.string().min(1),
  body: z.string().optional(),
  // A new item starts as an idea or a draft. Scheduled and published are
  // reached only through the gates below, which stamp the sign-off.
  status: z.enum(['idea', 'draft']).default('idea'),
  scheduled_for: z.string().optional(),
  author_id: z.string().uuid().optional().or(z.literal('')),
});

export async function createContent(formData: FormData) {
  const raw = Object.fromEntries(formData.entries());
  const parsed = contentSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.errors[0].message };

  const auth = await getAuthedRepositories();
  if (!auth.ok) return { error: auth.error };
  const data = parsed.data;

  try {
    await auth.repositories.content.createItem({
      title: data.title,
      type: data.type,
      body: data.body || null,
      status: data.status,
      scheduledFor: data.scheduled_for || null,
      authorId: data.author_id || null,
    });
  } catch (err) {
    return { error: humanizeError(err) };
  }

  revalidatePath('/content');
  revalidatePath('/');
  return { success: true };
}

/** The only states a body can be edited in. Must agree with the editor's EDITABLE_STATUSES. */
const EDITABLE_STATUSES: readonly ContentStatus[] = ['idea', 'draft'];

/** The owner refusal, or null when the signed-in user may act. */
function refuseNonOwner(item: ContentOwnership, userId: string): string | null {
  return canActOn({ ownerId: item.ownerTeamMemberId, userId }) ? null : ownerRefusal(item.ownerName);
}

function revalidateItem(id: string) {
  revalidatePath('/content');
  revalidatePath(`/content/${id}`);
}

/**
 * Persist a manual edit to a draft's title/body. Only ideas and drafts are
 * editable: a scheduled post is read-only until it is unscheduled, and only
 * the owner (or anyone, on a shared post) may edit.
 *
 * The compliance reset that used to live here — an edit to an account- or
 * campaign-linked draft returns it to pending so the recheck listener re-runs
 * Lex — is now the repository's, because it is an invariant rather than a
 * caller's choice. What stays here is the refusals, which are copy.
 */
export async function updateContentBody(id: string, input: { title?: string; body: string }) {
  const auth = await getAuthedRepositories();
  if (!auth.ok) return { error: auth.error };
  const { content } = auth.repositories;

  try {
    const guard = await content.getEditGuard(resolveReadContext(), id);
    if (!guard) return { error: 'Content item not found.' };
    const refusal = refuseNonOwner(guard, auth.user.id);
    if (refusal) return { error: refusal };
    if (guard.status === 'scheduled') {
      return { error: 'Unschedule the post before editing it.' };
    }
    if (!EDITABLE_STATUSES.includes(guard.status)) {
      return { error: 'Published content can no longer be edited.' };
    }
    if (guard.isPublishLocked) {
      return { error: 'This post is being published right now and cannot be edited.' };
    }
    if (guard.isThread) {
      return { error: 'Thread segments are edited per segment, not here.' };
    }

    await content.updateBody(id, input);
  } catch (err) {
    return { error: humanizeError(err) };
  }

  revalidateItem(id);
  return { success: true };
}

/**
 * Schedule a LinkedIn draft for API publishing (or re-schedule one). Scheduling
 * is the sign-off: the repository stamps approved_by with the caller and
 * approved_at with now in the same update. The publish poller enforces the
 * same gates again at post time; failing early here gives the human an
 * actionable error instead of a held card.
 */
export async function scheduleContent(id: string, scheduledFor: string) {
  const when = new Date(scheduledFor);
  if (Number.isNaN(when.getTime())) return { error: 'Pick a valid date and time.' };

  const auth = await getAuthedRepositories();
  if (!auth.ok) return { error: auth.error };
  const { content } = auth.repositories;

  try {
    // One read where there were three. The gate gathers the item, its account's
    // credential and the platform's character limit; the rules below — and
    // their wording — stay here, because a director reads them.
    const gate = await content.getPublishGate(resolveReadContext(), id);
    if (!gate) return { error: 'Content item not found.' };

    const refusal = refuseNonOwner(gate, auth.user.id);
    if (refusal) return { error: refusal };
    if (gate.type !== 'linkedin') {
      return { error: 'Only LinkedIn posts can be scheduled for API publishing.' };
    }
    if (gate.status !== 'draft' && gate.status !== 'scheduled') {
      return { error: 'Only a draft can be scheduled.' };
    }
    if (gate.complianceStatus !== 'cleared' && gate.complianceStatus !== 'overridden') {
      return { error: 'Compliance review has not cleared this post.' };
    }
    if (gate.isThread) {
      return { error: 'Threads are not supported on LinkedIn.' };
    }
    if (!gate.body || !gate.body.trim()) {
      return { error: 'The post body is empty.' };
    }
    if (!gate.socialAccountId) {
      return { error: 'Link the post to a social account first.' };
    }
    if (!gate.credentialExpiresAt) {
      return {
        error: 'The LinkedIn account is not connected — connect it in Settings → Integrations.',
      };
    }
    if (new Date(gate.credentialExpiresAt).getTime() <= Date.now()) {
      return {
        error: 'The LinkedIn token has expired — reconnect it in Settings → Integrations.',
      };
    }
    if (gate.maxChars && gate.body.length > gate.maxChars) {
      return {
        error: `The post is ${gate.body.length} characters — LinkedIn allows ${gate.maxChars}.`,
      };
    }

    await content.schedule(id, when);
  } catch (err) {
    return { error: humanizeError(err) };
  }

  revalidateItem(id);
  return { success: true };
}

/** Publish immediately: schedule for now — the poller picks it up within a minute. */
export async function postContentNow(id: string) {
  return scheduleContent(id, new Date().toISOString());
}

/**
 * Take a scheduled post back to draft so it can be edited. Clears the time and
 * the sign-off; compliance stays as it is (an edit resets it).
 */
export async function unscheduleContent(id: string) {
  const auth = await getAuthedRepositories();
  if (!auth.ok) return { error: auth.error };
  const { content } = auth.repositories;

  try {
    const guard = await content.getEditGuard(resolveReadContext(), id);
    if (!guard) return { error: 'Content item not found.' };
    const refusal = refuseNonOwner(guard, auth.user.id);
    if (refusal) return { error: refusal };
    if (guard.status !== 'scheduled') return { error: 'This post is not scheduled.' };
    if (guard.isPublishLocked) {
      return { error: 'This post is being published right now and cannot be unscheduled.' };
    }

    await content.unschedule(id);
  } catch (err) {
    return { error: humanizeError(err) };
  }

  revalidateItem(id);
  return { success: true };
}

/**
 * Record a draft published by hand — an X post, newsletter, email or blog,
 * none of which the poller publishes. Marking it posted is the sign-off, so
 * the same Lex gate as scheduling applies.
 */
export async function markContentPosted(id: string) {
  const auth = await getAuthedRepositories();
  if (!auth.ok) return { error: auth.error };
  const { content } = auth.repositories;

  try {
    const gate = await content.getPublishGate(resolveReadContext(), id);
    if (!gate) return { error: 'Content item not found.' };

    const refusal = refuseNonOwner(gate, auth.user.id);
    if (refusal) return { error: refusal };
    if (gate.type === 'linkedin') {
      return { error: 'LinkedIn posts are published by scheduling them.' };
    }
    if (gate.status !== 'draft') {
      return { error: 'Only a draft can be marked posted.' };
    }
    if (gate.complianceStatus !== 'cleared' && gate.complianceStatus !== 'overridden') {
      return { error: 'Compliance review has not cleared this post.' };
    }

    await content.markPosted(id);
  } catch (err) {
    return { error: humanizeError(err) };
  }

  revalidateItem(id);
  return { success: true };
}

/**
 * Archive, restore, or start an idea as a draft. Every other move goes
 * through a gate above: scheduling and marking posted are the sign-off, and
 * unscheduling clears it.
 */
export async function updateContentStatus(id: string, status: string) {
  if (status !== 'archived' && status !== 'draft') {
    return { error: 'Schedule or mark the post as posted to move it on.' };
  }

  const auth = await getAuthedRepositories();
  if (!auth.ok) return { error: auth.error };
  const { content } = auth.repositories;

  try {
    const guard = await content.getEditGuard(resolveReadContext(), id);
    if (!guard) return { error: 'Content item not found.' };
    const refusal = refuseNonOwner(guard, auth.user.id);
    if (refusal) return { error: refusal };
    if (status === 'archived' && guard.status === 'published') {
      return { error: 'Published content cannot be archived.' };
    }
    if (status === 'draft' && guard.status !== 'archived' && guard.status !== 'idea') {
      return { error: 'Only an idea or an archived post can be moved to drafts.' };
    }

    await content.setStatus(id, status);
  } catch (err) {
    return { error: humanizeError(err) };
  }

  revalidateItem(id);
  return { success: true };
}
