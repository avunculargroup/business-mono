'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, FileText, Newspaper, UserRound, type LucideIcon } from 'lucide-react';
import { PRIMARY, primaryFor, type PrimaryKey } from '@/lib/navigation';
import styles from './TabBar.module.css';

const ICONS: Record<PrimaryKey, LucideIcon> = {
  brief: Newspaper,
  reference: BookOpen,
  prepare: FileText,
  account: UserRound,
};

/**
 * The phone's four places, fixed to the bottom.
 *
 * Four tabs and no scrolling: a bottom bar works with three to five
 * destinations, and the old nav's sideways scroll is what this replaces. The
 * label is always visible and is the accessible name; the icon is decoration.
 * No accent, no gold and no badge counts — a count on a tab is a prompt to
 * open it, and nothing here is urgent.
 *
 * Hidden above 900px, where `Nav` carries the same places.
 */
export function TabBar() {
  const current = primaryFor(usePathname());

  return (
    <nav className={styles.bar} aria-label="Main">
      <ul className={styles.tabs}>
        {PRIMARY.map((place) => {
          const Icon = ICONS[place.key];
          const isCurrent = current === place.key;
          return (
            <li key={place.key}>
              <Link
                href={place.href}
                className={`${styles.tab} ${isCurrent ? styles.current : ''}`}
                aria-current={isCurrent ? 'page' : undefined}
              >
                <Icon size={22} strokeWidth={isCurrent ? 1.75 : 1.5} aria-hidden="true" />
                <span>{place.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
