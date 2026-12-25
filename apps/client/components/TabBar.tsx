'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, Newspaper, NotebookPen, UserRound, type LucideIcon } from 'lucide-react';
import { useClientEdition } from '@/lib/client-editions/context';
import { PRIMARY, primaryFor, shownIn, type PrimaryKey } from '@/lib/navigation';
import { LinkPending } from './LinkPending';
import { startAtTop } from './StartAtTop';
import styles from './TabBar.module.css';

const ICONS: Record<PrimaryKey, LucideIcon> = {
  brief: Newspaper,
  reference: BookOpen,
  prepare: NotebookPen,
  account: UserRound,
};

/**
 * The phone's four places, fixed to the bottom.
 *
 * Four tabs and no scrolling: a bottom bar works with three to five
 * destinations, and the old nav's sideways scroll is what this replaces. The
 * label is always visible and is the accessible name; the icon is decoration.
 * The current tab carries a short gold line at its top edge: gold as a line
 * marks a place, gold as a dot means freshness, and the two never swap (see
 * `Freshness`). No badge counts: a count on a tab is a prompt to open it, and
 * nothing here is urgent.
 *
 * Prepare is a notebook and pen rather than a page with lines, because The
 * Brief's newspaper is already a page with lines and the two read as one shape
 * at 22px.
 *
 * Hidden above 900px, where `Nav` carries the same places.
 */
export function TabBar() {
  const current = primaryFor(usePathname());
  const edition = useClientEdition();

  return (
    <nav className={styles.bar} aria-label="Main">
      <ul className={styles.tabs}>
        {PRIMARY.filter((place) => shownIn(edition, place)).map((place) => {
          const Icon = ICONS[place.key];
          const isCurrent = current === place.key;
          return (
            <li key={place.key}>
              <Link
                href={place.href}
                onNavigate={() => startAtTop(place.href)}
                className={`${styles.tab} ${isCurrent ? styles.current : ''}`}
                aria-current={isCurrent ? 'page' : undefined}
              >
                <Icon size={22} strokeWidth={isCurrent ? 1.75 : 1.5} aria-hidden="true" />
                <span>{place.label}</span>
                <LinkPending />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
