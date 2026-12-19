'use client';

import { useLayoutEffect } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Open a page at the top when it was reached from the nav.
 *
 * Next.js scrolls a new page into view on its own only when it judges the
 * page's top to be off screen, and it makes that check once, against the
 * loading screen (`layout-router`'s `ScrollAndFocusHandler`). On Minute the old
 * scroll position survived it: tap Prepare from far down The Brief and the
 * loading screen arrived with only the footer and the end of the grey shapes
 * in view. So the nav says where it is going, and the shell scrolls to the top
 * in the same commit that swaps in the loading screen, before the browser
 * paints, rather than leaving it to that check.
 *
 * Back and forward never call `startAtTop`, so the browser still returns a
 * subscriber to where they were. A tap on the place they are already in goes
 * to the top at once, as a tab bar does.
 */

/** The pathname a nav tap is on its way to, until the shell has scrolled. */
let target: string | null = null;

/** Call from a nav link's `onNavigate`, with that link's `href`. */
export function startAtTop(href: string) {
  const pathname = new URL(href, window.location.href).pathname;
  if (pathname === window.location.pathname) {
    target = null;
    window.scrollTo(0, 0);
    return;
  }
  target = pathname;
}

/** Rendered once, in the authenticated shell. Draws nothing. */
export function StartAtTop() {
  const pathname = usePathname();

  // A layout effect runs after the new route's DOM is in place and before the
  // browser paints it, so the loading screen is never drawn scrolled down.
  useLayoutEffect(() => {
    if (target === null) return;
    const arrived = target === pathname;
    target = null;
    if (arrived) window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}
