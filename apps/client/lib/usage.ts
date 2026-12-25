import { after } from 'next/server';
import type { ClientDataContext, ClientSection } from '@platform/data';

/**
 * Count that this seat opened a section. Never content.
 *
 * Called from each page's server component with a literal section, so the
 * only thing that reaches the database is a member of `CLIENT_SECTIONS`:
 * no path, no query string, no referrer. Recorded on render rather than in
 * middleware because middleware also sees `<Link>` prefetches, which would
 * count sections nobody opened.
 *
 * Runs in `after()`, once the response has gone, so a slow insert never holds
 * up a page. Best-effort throughout: a usage count that fails is a missing
 * row in a go/no-go review, and a usage count that throws is a broken page
 * for a paying subscriber. Only one of those is acceptable.
 */
export function noteVisit(repositories: ClientDataContext, section: ClientSection): void {
  const record = async () => {
    try {
      await repositories.writes.recordVisit(section);
    } catch {
      // Deliberately silent; see above.
    }
  };

  try {
    after(record);
  } catch {
    // Outside a request scope — a test rendering the page as a function, or a
    // build-time render. There is no visit to count.
  }
}
