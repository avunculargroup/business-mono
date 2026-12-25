import type { ContentRepository } from '@platform/data';
import { resolveReadContext } from '@platform/data-supabase';
import { canActOn, ownerRefusal } from './ownership';

/**
 * The refusal for an action on a content item the signed-in user may not
 * change, or null when they may. For actions outside `app/actions/content.ts`
 * (feedback, the image slot) that only need the ownership rule, not the
 * lifecycle ones.
 */
export async function contentOwnerRefusal(
  content: ContentRepository,
  contentItemId: string,
  userId: string,
): Promise<string | null> {
  const guard = await content.getEditGuard(resolveReadContext(), contentItemId);
  if (!guard) return 'That draft could not be found.';
  return canActOn({ ownerId: guard.ownerTeamMemberId, userId }) ? null : ownerRefusal(guard.ownerName);
}
