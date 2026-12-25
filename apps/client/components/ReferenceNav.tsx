'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import {
  REFERENCE_HUB,
  REFERENCE_SECTIONS,
  isReferencePath,
  referenceSectionFor,
  shownIn,
} from '@/lib/navigation';
import { useClientEdition } from '@/lib/client-editions/context';
import { LinkPending } from './LinkPending';
import { startAtTop } from './StartAtTop';
import styles from './ReferenceNav.module.css';

/**
 * The second row inside Reference.
 *
 * Desktop: a strip of the sections, "All reference" first. Phone: no strip —
 * a back link to the hub above the page header, and the Reference tab stays
 * current. Both are rendered and the breakpoint chooses, so the markup does
 * not depend on a width the server cannot know.
 *
 * Renders nothing outside Reference, and lists only the sections the
 * subscriber's edition allows.
 */
export function ReferenceNav() {
  const pathname = usePathname();
  const edition = useClientEdition();

  if (!isReferencePath(pathname)) return null;

  const section = referenceSectionFor(pathname);
  const onHub = pathname === REFERENCE_HUB;

  return (
    <>
      <nav className={styles.strip} aria-label="Reference sections">
        <ul className={styles.items}>
          <li>
            <Link
              href={REFERENCE_HUB}
              onNavigate={() => startAtTop(REFERENCE_HUB)}
              className={`${styles.item} ${onHub ? styles.current : ''}`}
              aria-current={onHub ? 'page' : undefined}
            >
              All reference
              <LinkPending />
            </Link>
          </li>
          {REFERENCE_SECTIONS.filter((one) => shownIn(edition, one)).map((one) => {
            const current = section?.href === one.href;
            return (
              <li key={one.href}>
                <Link
                  href={one.href}
                  onNavigate={() => startAtTop(one.href)}
                  className={`${styles.item} ${current ? styles.current : ''}`}
                  aria-current={current ? 'page' : undefined}
                >
                  {one.label}
                  <LinkPending />
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {section ? (
        <div className={styles.back}>
          <Link
            href={REFERENCE_HUB}
            className={styles.backLink}
            onNavigate={() => startAtTop(REFERENCE_HUB)}
          >
            <ChevronLeft size={16} strokeWidth={1.5} aria-hidden="true" />
            Reference
          </Link>
        </div>
      ) : null}
    </>
  );
}
