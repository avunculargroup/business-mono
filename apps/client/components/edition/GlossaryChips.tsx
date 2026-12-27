import Link from 'next/link';
import { BookOpen, Scale } from 'lucide-react';
import type { GlossaryChip } from '@/lib/glossary';
import type { LawChip } from '@/lib/law';
import styles from './GlossaryChips.module.css';

/**
 * The terms a section of the Brief uses, as chips to their glossary entries,
 * and the legislation, rulings and cases it names, as chips to theirs.
 *
 * Under the section's content and above the next hairline, so the chips read
 * as part of the section they came from. One hairline for both rows. Nothing
 * at all when the section uses no published term and names no entry: an empty
 * "In the glossary" row would be a stated list with nothing in it.
 */
export function GlossaryChips({
  chips,
  label,
  law = [],
}: {
  chips: GlossaryChip[];
  label: string;
  law?: LawChip[];
}) {
  if (chips.length === 0 && law.length === 0) return null;

  return (
    <div className={styles.glossary}>
      {chips.length > 0 ? (
        <>
          <p className={styles.label} id={`${label}-glossary`}>
            In the glossary
          </p>
          <ul className={styles.chips} aria-labelledby={`${label}-glossary`}>
            {chips.map((chip) => (
              <li key={chip.slug}>
                <Link href={`/glossary/${chip.slug}`} className={styles.chip}>
                  <BookOpen size={14} strokeWidth={1.5} aria-hidden="true" />
                  {chip.term}
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {law.length > 0 ? (
        <>
          <p
            className={`${styles.label} ${chips.length > 0 ? styles.labelAfter : ''}`}
            id={`${label}-law`}
          >
            In law and rulings
          </p>
          <ul className={styles.chips} aria-labelledby={`${label}-law`}>
            {law.map((chip) => (
              <li key={chip.slug}>
                <Link href={`/law/${chip.slug}`} className={styles.chip}>
                  <Scale size={14} strokeWidth={1.5} aria-hidden="true" />
                  {chip.title}
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
