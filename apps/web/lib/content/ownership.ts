/**
 * Who may change a content item.
 *
 * The owner of an item is the owner of its social account. An item with no
 * account, or on an account nobody owns (the company account), is shared: any
 * team member may edit it or sign it off. Reading is never restricted.
 *
 * The database enforces the same rule in `content_items_enforce_owner`; this
 * is the copy the server actions and the editor use to refuse early and to
 * decide which controls to render.
 */
export function canActOn({ ownerId, userId }: { ownerId: string | null; userId: string | null }): boolean {
  if (ownerId === null) return true;
  return userId !== null && ownerId === userId;
}

/** "Chris" from "Chris Pollard". Falls back to "the owner" when the name is unknown. */
export function ownerFirstName(fullName: string | null | undefined): string {
  const first = fullName?.trim().split(/\s+/)[0];
  return first || 'the owner';
}

/** The refusal every mutating content action returns to a non-owner. */
export function ownerRefusal(ownerName: string | null | undefined): string {
  return `Only ${ownerFirstName(ownerName)} can change this post.`;
}
