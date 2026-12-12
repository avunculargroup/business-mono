import type { IndicatorChange } from '@platform/data';
import { shortDate } from '@/lib/edition';
import styles from './ChangeFigure.module.css';

/**
 * A series' change since its previous observation: "+1,222 AUD since 10 Dec".
 *
 * One colour, no arrow. The sign states the direction as a fact; colour or an
 * arrow would characterise it, and a figure characterised as good or bad news
 * next to a price is an editorial position the app does not take. The figure
 * was computed by a view and arrives formatted, so nothing here does arithmetic.
 *
 * With no change — one observation held — it renders `absent`, which the
 * caller words for its context.
 */
export function ChangeFigure({
  change,
  absent,
}: {
  change: IndicatorChange | null;
  absent: string;
}) {
  if (change === null) return <span className={styles.absent}>{absent}</span>;

  const since = shortDate(change.since);

  return (
    <span className={styles.change}>
      <span className={styles.figure}>
        {change.value}
        {change.unit ? <span className={styles.unit}> {change.unit}</span> : null}
      </span>
      {since ? <span className={styles.since}> since {since}</span> : null}
    </span>
  );
}
