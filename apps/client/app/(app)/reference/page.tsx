import type { Metadata } from 'next';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { REFERENCE_GROUPS, REFERENCE_SECTIONS, shownIn } from '@/lib/navigation';
import { requireClientEdition } from '@/lib/client-editions/resolve';
import { requireClientRepositories, readContext } from '@/lib/repositories';
import { noteVisit } from '@/lib/usage';
import page from '@/components/Page.module.css';
import styles from './reference.module.css';

export const metadata: Metadata = { title: 'Reference' };

/**
 * Everything Minute keeps, behind one door.
 *
 * The groups and sections come from `lib/navigation.ts`, the same list the
 * sub-nav reads, so a section cannot be on one and missing from the other.
 * Both show only the sections the subscriber's edition allows, and a group
 * left with none is not rendered. Captions and descriptions are copy, from the
 * edition config.
 *
 * The meta on the right is a count from a read that already exists, and only
 * where one is cheap. A read that fails or comes back empty shows no meta
 * rather than "0": a zero would state that nothing is there, and a failed read
 * does not know that. A section the edition hides is not read at all.
 */
export default async function ReferencePage() {
  const [repositories, edition] = await Promise.all([
    requireClientRepositories(),
    requireClientEdition(),
  ]);
  noteVisit(repositories, 'reference');
  const ctx = readContext();
  const weekAgo = new Date(new Date(ctx.asOf ?? Date.now()).getTime() - 7 * 86_400_000).toISOString();

  const sections = REFERENCE_SECTIONS.filter((section) => shownIn(edition, section));
  const groups = REFERENCE_GROUPS.filter((group) =>
    sections.some((section) => section.group === group.key),
  );
  const shows = (href: string) => sections.some((section) => section.href === href);

  const [editions, indicators, signals, register] = await Promise.all([
    // `total` from a one-row page: the count without the archive.
    shows('/editions')
      ? countOf(repositories.brief.archive(ctx, { limit: 1 }).then((page) => page.total))
      : null,
    shows('/indicators') ? countOf(repositories.indicators.available(ctx)) : null,
    shows('/signals') ? countOf(repositories.signals.list(ctx, { since: weekAgo })) : null,
    shows('/register') ? countOf(repositories.register.list(ctx)) : null,
  ]);

  const meta: Record<string, string | null> = {
    '/editions': editions ? `${editions} ${editions === 1 ? 'edition' : 'editions'}` : null,
    '/indicators': indicators
      ? `${indicators} ${indicators === 1 ? 'indicator' : 'indicators'}`
      : null,
    '/signals': signals ? `${signals} this week` : null,
    '/register': register ? `${register} ${register === 1 ? 'record' : 'records'}` : null,
  };

  return (
    <>
      <header className={page.header}>
        <h1 className={page.title}>Reference</h1>
        <p className={page.lede}>{edition.copy.ledes.reference}</p>
      </header>

      <div className={styles.groups}>
        {groups.map((group) => (
          <section key={group.key} className={styles.group} aria-labelledby={`group-${group.key}`}>
            <h2 id={`group-${group.key}`} className={styles.groupTitle}>
              {group.title}
            </h2>
            <p className={styles.caption}>{edition.copy.referenceCaptions[group.key]}</p>
            <ul className={styles.rows}>
              {sections.filter((section) => section.group === group.key).map(
                (section) => (
                  <li key={section.href}>
                    <Link href={section.href} className={styles.row}>
                      <span className={styles.text}>
                        <span className={styles.label}>{section.label}</span>
                        <span className={styles.description}>
                          {edition.copy.referenceDescriptions[section.route]}
                        </span>
                      </span>
                      {meta[section.href] ? (
                        <span className={styles.meta}>{meta[section.href]}</span>
                      ) : null}
                      <ChevronRight
                        className={styles.chevron}
                        size={16}
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                ),
              )}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}

/** A count, or null when the read failed. Empty and failed both show nothing. */
async function countOf(read: Promise<unknown[] | number>): Promise<number | null> {
  try {
    const value = await read;
    return typeof value === 'number' ? value : value.length;
  } catch {
    return null;
  }
}
