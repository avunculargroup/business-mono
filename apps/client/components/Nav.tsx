'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useClientEdition } from '@/lib/client-editions/context';
import { PRIMARY, primaryFor, shownIn } from '@/lib/navigation';
import { LinkPending } from './LinkPending';
import { startAtTop } from './StartAtTop';
import { Lockup } from './Lockup';
import styles from './Nav.module.css';

/**
 * The top bar: the lockup and the three places, with Account pushed right.
 *
 * Three places rather than eight routes. The Brief is the habit surface and
 * Prepare is the value; the reference material sits behind one door and its
 * sections get their own strip (`ReferenceNav`) once a subscriber is inside.
 *
 * "The Brief" rather than "Home" and "Prepare" rather than "Documents":
 * vernacular from `references/naming.md`, and the nav is the first place a
 * subscriber learns it.
 *
 * At phone width the links are hidden and `TabBar` carries the same four
 * places. Both are `aria-label="Main"`, and only one is displayed at a time.
 * Both show only the places the subscriber's edition allows.
 */
export function Nav() {
  const current = primaryFor(usePathname());
  const edition = useClientEdition();
  const shown = PRIMARY.filter((place) => shownIn(edition, place));
  const places = shown.filter((place) => place.key !== 'account');
  const account = shown.find((place) => place.key === 'account');

  return (
    <div className={styles.bar}>
      <Link
        href="/"
        className={styles.home}
        aria-label="Minute, by Bitcoin Treasury Solutions"
        onNavigate={() => startAtTop('/')}
      >
        {/* The BTS mark carries the parent brand at phone width, where the
            lockup's endorsement line is hidden. Decorative: the link is named.
            Plain <img> as in apps/web, because next/image does not optimise SVG. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/bts-logo.svg" alt="" width={28} height={28} className={styles.mark} />
        <Lockup variant="horizontal" />
      </Link>

      <nav className={styles.nav} aria-label="Main">
        <ul className={styles.links}>
          {places.map((place) => (
            <li key={place.key}>
              <Link
                href={place.href}
                onNavigate={() => startAtTop(place.href)}
                className={`${styles.link} ${current === place.key ? styles.current : ''}`}
                aria-current={current === place.key ? 'page' : undefined}
              >
                {place.label}
                <LinkPending />
              </Link>
            </li>
          ))}
        </ul>

        {account ? (
          <Link
            href={account.href}
            onNavigate={() => startAtTop(account.href)}
            className={`${styles.link} ${styles.account} ${current === 'account' ? styles.current : ''}`}
            aria-current={current === 'account' ? 'page' : undefined}
          >
            {account.label}
            <LinkPending />
          </Link>
        ) : null}
      </nav>
    </div>
  );
}
