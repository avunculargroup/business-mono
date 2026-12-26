import Link from 'next/link';
import { BookOpen } from 'lucide-react';
import type { GlossaryChip } from '@/lib/glossary';
import styles from './GlossaryChips.module.css';

/**
 * The terms a section of the Brief uses, as chips to their glossary entries.
 *
 * Under the section's content and above the next hairline, so the chips read
 * as part of the section they came from. Nothing at all when the section uses
 * no published term: an empty "In the glossary" row would be a stated list
 * with nothing in it.
 */
export function GlossaryChips({ chips, label }: { chips: GlossaryChip[]; label: string }) {
  if (chips.length === 0) return null;

  return (
    <div className={styles.glossary}>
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
    </div>
  );
}
