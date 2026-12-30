import type { Metadata } from 'next';
import Link from 'next/link';
import type { ClientReport } from '@platform/data';
import { EmptyDay } from '@/components/EmptyDay';
import { NewTag } from '@/components/NewTag';
import { ReportCover } from '@/components/ReportCover';
import { requireClientEdition } from '@/lib/client-editions/resolve';
import { groupReports, isNewReport, metaLine, publishersOf } from '@/lib/reports';
import { requireClientRepositories, readContext } from '@/lib/repositories';
import { noteVisit } from '@/lib/usage';
import page from '@/components/Page.module.css';
import styles from './reports.module.css';

export const metadata: Metadata = { title: 'Reports' };

/**
 * Every published report: the latest set apart with its summary, then the
 * rest as covers, grouped by when they came. A publisher filter narrows the
 * list through the URL, so a filtered view can be linked to and needs no
 * client code; only publishers with a report are offered.
 */
export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ publisher?: string }>;
}) {
  const [{ publisher }, repositories, edition] = await Promise.all([
    searchParams,
    requireClientRepositories(),
    requireClientEdition(),
  ]);
  noteVisit(repositories, 'reports');
  const ctx = readContext();
  const now = new Date(ctx.asOf ?? Date.now());

  const all = await repositories.reports.list(ctx);
  const publishers = publishersOf(all);
  const selected = publishers.some((one) => one.name === publisher) ? publisher! : null;
  const shown = selected ? all.filter((report) => report.publisherName === selected) : all;
  const [lead, ...rest] = shown;

  return (
    <>
      <header className={page.header}>
        <h1 className={page.title}>Reports</h1>
        <p className={page.lede}>{edition.copy.ledes.reports}</p>
      </header>

      {!lead ? (
        <EmptyDay
          headline={edition.copy.emptyStates.reportsNone.headline}
          detail={edition.copy.emptyStates.reportsNone.detail}
        />
      ) : (
        <div className={styles.layout}>
          {publishers.length > 1 ? (
            <nav className={styles.index} aria-label="Publishers">
              <p className={styles.indexLabel}>Publisher</p>
              <ul className={styles.indexList}>
                <li>
                  <Link
                    href="/reports"
                    className={`${styles.indexLink} ${selected === null ? styles.indexCurrent : ''}`}
                    aria-current={selected === null ? 'page' : undefined}
                  >
                    <span>All publishers</span>
                    <span className={styles.indexCount}>{all.length}</span>
                  </Link>
                </li>
                {publishers.map((one) => (
                  <li key={one.name}>
                    <Link
                      href={`/reports?publisher=${encodeURIComponent(one.name)}`}
                      className={`${styles.indexLink} ${selected === one.name ? styles.indexCurrent : ''}`}
                      aria-current={selected === one.name ? 'page' : undefined}
                    >
                      <span>{one.name}</span>
                      <span className={styles.indexCount}>{one.count}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}

          <div className={styles.main}>
            <article className={styles.lead}>
              <ReportCover report={lead} size="md" />
              <div className={styles.leadText}>
                <p className={styles.eyebrow}>
                  {isNewReport(lead, now) ? <NewTag /> : null}
                  Latest report
                </p>
                <h2 className={styles.leadTitle}>
                  <Link href={`/reports/${lead.slug}`}>{lead.title}</Link>
                </h2>
                <p className={styles.meta}>{metaLine(lead)}</p>
                <p className={styles.leadSummary}>{lead.summary}</p>
              </div>
            </article>

            {groupReports(rest, now).map((group) => (
              <section key={group.key} aria-labelledby={`reports-${group.key}`}>
                <h2 id={`reports-${group.key}`} className={styles.groupTitle}>
                  {group.title}
                  <span className={styles.groupCount}>
                    {group.reports.length} {group.reports.length === 1 ? 'report' : 'reports'}
                  </span>
                </h2>
                <ul className={styles.grid}>
                  {group.reports.map((report) => (
                    <CoverCard key={report.slug} report={report} now={now} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function CoverCard({ report, now }: { report: ClientReport; now: Date }) {
  return (
    <li>
      <Link href={`/reports/${report.slug}`} className={styles.card}>
        <ReportCover report={report} size="md" />
        <span className={styles.cardTitle}>
          {isNewReport(report, now) ? <NewTag /> : null}
          {report.title}
        </span>
        <span className={styles.cardMeta}>{metaLine(report)}</span>
        <span className={styles.cardSummary}>{report.summary}</span>
      </Link>
    </li>
  );
}
