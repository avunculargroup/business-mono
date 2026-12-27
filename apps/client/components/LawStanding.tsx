import type { LawStanding as Standing } from '@platform/data';
import { STANDING_LABEL, STANDING_TONE } from '@/lib/law';
import styles from './LawStanding.module.css';

/** An entry's standing as a small label, on the index, the entry and in a pack. */
export function LawStanding({ standing }: { standing: Standing }) {
  return (
    <span className={`${styles.standing} ${styles[STANDING_TONE[standing]]}`}>
      {STANDING_LABEL[standing]}
    </span>
  );
}
