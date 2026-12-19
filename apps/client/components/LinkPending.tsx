'use client';

import { useLinkStatus } from 'next/link';

/**
 * A marker for the link that has just been tapped, while its page is on the
 * way.
 *
 * Renders inside a `Link` and shows nothing itself. The nav styles read it with
 * `:has([data-link-pending])`, so the tapped place takes the current style at
 * once and the old one lets go, instead of the tap looking ignored until the
 * server answers. A hook can only report on the link around it, so this has to
 * be a child, and the styling has to come from the parent's CSS.
 */
export function LinkPending() {
  const { pending } = useLinkStatus();
  return pending ? <span data-link-pending="" hidden /> : null;
}
