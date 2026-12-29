import Link from 'next/link';
import { BarChart3 } from 'lucide-react';
import styles from './ContentInbox.module.css';

/** Pinned at the top of Published: how sent issues did, and who joined or left. */
export function NewsletterStatsRow({ href, selected }: { href: string; selected: boolean }) {
  return (
    <div>
      <h2 className={styles.day}>Newsletter</h2>
      <ul className={styles.rows}>
        <li className={styles.row} data-selected={selected || undefined}>
          <Link href={href} className={styles.rowLink} aria-current={selected ? 'true' : undefined}>
            <span className={styles.rowMain}>
              <span className={styles.rowTitle}>
                <BarChart3 size={16} strokeWidth={1.5} aria-hidden="true" />
                <span className={styles.titleText}>The Treasury Block</span>
              </span>
              <span className={styles.excerpt}>Sent issues and subscriber changes</span>
            </span>
          </Link>
        </li>
      </ul>
    </div>
  );
}
