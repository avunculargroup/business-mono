import type { Metadata } from 'next';
import Link from 'next/link';
import type { Brief } from '@platform/data';
import { EmptyDay } from '@/components/EmptyDay';
import { editionDate, editionMonth, editionPath } from '@/lib/edition';
import { requireClientEdition } from '@/lib/client-editions/resolve';
import { requireClientRepositories, readContext } from '@/lib/repositories';
import { noteVisit } from '@/lib/usage';
import page from '@/components/Page.module.css';
import styles from './editions.module.css';

export const metadata: Metadata = { title: 'Editions' };

const PAGE_SIZE = 30;

/**
 * Every past Brief, by date.
 *
 * Grouped by month, newest first, thirty to a page. Quiet days are listed and
 * tagged rather than filtered out: a run of them is information, and an archive
 * that hid them would make the record look busier than it was. Each row opens
 * the edition as it was published. Spec:
 * `docs/features/client-app/editions-spec.md`.
 */
export default async function EditionsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { page: requested } = await searchParams;
  const current = Math.max(1, Math.floor(Number(requested)) || 1);

  const [repositories, edition] = await Promise.all([
    requireClientRepositories(),
    requireClientEdition(),
  ]);
  noteVisit(repositories, 'editions');
  const archive = await repositories.brief.archive(readContext(), {
    limit: PAGE_SIZE,
    offset: (current - 1) * PAGE_SIZE,
  });

  return (
    <>
      <header className={page.header}>
        <h1 className={page.title}>Editions</h1>
        <p className={page.lede}>{edition.copy.ledes.editions}</p>
      </header>

      {archive.total === 0 ? (
        <EmptyDay
          headline={edition.copy.emptyStates.editionsNone.headline}
          detail={edition.copy.emptyStates.editionsNone.detail}
        />
      ) : archive.items.length === 0 ? (
        <EmptyDay
          headline={edition.copy.emptyStates.editionsPageEmpty.headline}
          detail={edition.copy.emptyStates.editionsPageEmpty.detail}
        />
      ) : (
        months(archive.items).map(([month, briefs]) => (
          <section key={month} className={styles.month} aria-labelledby={headingId(month)}>
            <h2 id={headingId(month)} className={styles.monthTitle}>
              {month}
            </h2>
            <ul className={styles.list}>
              {briefs.map((brief) => (
                <li key={brief.id}>
                  <EditionRow brief={brief} />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}

      {current > 1 || archive.hasMore ? (
        <nav className={styles.pager} aria-label="Pages of editions">
          {current > 1 ? (
            <Link href={pageHref(current - 1)} className={styles.pageLink}>
              Newer editions
            </Link>
          ) : null}
          {archive.hasMore ? (
            <Link href={pageHref(current + 1)} className={styles.pageLink}>
              Older editions
            </Link>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}

function EditionRow({ brief }: { brief: Brief }) {
  return (
    <Link href={editionPath(brief)} className={styles.row}>
      <span className={styles.date}>{editionDate(brief.publishedAt) ?? brief.publishedAt}</span>
      {brief.isQuietDay ? (
        <span className={styles.quietTag}>Quiet day</span>
      ) : (
        <span className={styles.summary}>
          {/* The first finding's own words, as on the Brief's recent days. */}
          {brief.findings[0]?.headline || 'Summary only'}
          {brief.findings.length > 1 ? (
            <span className={styles.more}> and {brief.findings.length - 1} more</span>
          ) : null}
        </span>
      )}
    </Link>
  );
}

/** Consecutive runs by month. The list is already newest first. */
function months(briefs: Brief[]): Array<[string, Brief[]]> {
  const groups: Array<[string, Brief[]]> = [];
  for (const brief of briefs) {
    const month = editionMonth(brief);
    const last = groups[groups.length - 1];
    if (last && last[0] === month) last[1].push(brief);
    else groups.push([month, [brief]]);
  }
  return groups;
}

function headingId(month: string): string {
  return `month-${month.toLowerCase().replace(/\s+/g, '-')}`;
}

function pageHref(n: number): string {
  return n === 1 ? '/editions' : `/editions?page=${n}`;
}
