import styles from './Freshness.module.css';
import { isPastDue } from '@/lib/freshness';

/**
 * How old a fact is, in words, underlined in gold while it is fresh.
 *
 * The gold underline means fresh and nothing else. It never marks a figure or
 * a direction: the moment gold also means "good", it means neither, and a
 * colour that means "good" next to a number is an implied view. (The gold
 * block beside a section head is decoration, and the gold line under the
 * current tab marks a place. Neither sits on a fact.)
 *
 * Past its expected cadence, allowing for publication lag (see isPastDue), it
 * loses the underline and turns to the warning tone, because a stale figure is
 * a different kind of thing from a fresh one and should not read as more of
 * the same.
 */
export function Freshness({
  asAt,
  expectedCadenceDays,
  allowanceDays,
  now = new Date(),
}: {
  asAt: string;
  expectedCadenceDays?: number;
  /**
   * Days past the cadence before the warning tone. Defaults to the publication
   * lag a data feed allows (see isPastDue). Headlines have no release lag, so
   * they pass 0 and warn the second day.
   */
  allowanceDays?: number;
  now?: Date;
}) {
  const observed = new Date(asAt);

  if (Number.isNaN(observed.getTime())) {
    // Absence is a fact. An undated figure says so rather than rendering a
    // blank space where a date should be.
    return (
      <span className={styles.freshness}>No date stated</span>
    );
  }

  const days = Math.floor((now.getTime() - observed.getTime()) / 86_400_000);
  const stale =
    allowanceDays !== undefined && expectedCadenceDays !== undefined
      ? days > expectedCadenceDays + allowanceDays
      : isPastDue(days, expectedCadenceDays);

  return (
    <span
      className={`${styles.freshness} ${stale ? styles.stale : styles.fresh}`}
      title={`As at ${asAt}`}
    >
      <span className={styles.age}>
        {describeAge(days)}
        {stale && expectedCadenceDays !== undefined
          ? expectedCadenceDays === 1
            ? ', expected daily'
            : `, expected every ${expectedCadenceDays} days`
          : ''}
      </span>
    </span>
  );
}

/**
 * Age in words, because "401 days ago" is a signal and "2025-08-06" is a date.
 *
 * The spec makes the point about the signals feed and it holds everywhere: a
 * reader converting a date to an age in their head is a reader who does not
 * notice the number is old.
 */
function describeAge(days: number): string {
  if (days < 0) return 'Dated ahead';
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
  if (days < 730) return `${Math.floor(days / 30)} months ago`;
  return `${Math.floor(days / 365)} years ago`;
}
