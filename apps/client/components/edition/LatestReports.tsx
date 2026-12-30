import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { ClientReport } from '@platform/data';
import { NewTag } from '@/components/NewTag';
import { ReportCover } from '@/components/ReportCover';
import { isNewReport, metaLine } from '@/lib/reports';
import styles from './LatestReports.module.css';

/**
 * The latest reports, newest first: the newest with its cover, summary and
 * key points, then the rest as rows. Five on a wide screen, four on a phone,
 * where the last row is hidden in CSS. Each links to its page in Reference,
 * which links to the publisher.
 */
export function LatestReports({ reports, now }: { reports: ClientReport[]; now: Date }) {
  const [lead, ...rest] = reports;
  if (!lead) return null;

  return (
    <div className={styles.reports}>
      <article className={styles.lead}>
        <ReportCover report={lead} size="md" />
        <div className={styles.leadText}>
          <p className={styles.eyebrow}>
            {isNewReport(lead, now) ? <NewTag /> : null}
            Latest report
          </p>
          <h3 className={styles.leadTitle}>
            <Link href={`/reports/${lead.slug}`}>{lead.title}</Link>
          </h3>
          <p className={styles.meta}>{metaLine(lead)}</p>
          {lead.keyPoints.length > 0 ? (
            <ul className={styles.points}>
              {lead.keyPoints.slice(0, 3).map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          ) : (
            <p className={styles.summary}>{lead.summary}</p>
          )}
        </div>
      </article>

      {rest.length > 0 ? (
        <>
          <p className={styles.alsoLabel}>Also in Reports</p>
          <ul className={styles.rows}>
            {rest.map((report) => (
              <li key={report.slug} className={styles.row}>
                <Link href={`/reports/${report.slug}`} className={styles.rowLink}>
                  <span className={styles.rowTitle}>
                    {isNewReport(report, now) ? <NewTag /> : null}
                    {report.title}
                  </span>
                  <span className={styles.meta}>{metaLine(report)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <Link href="/reports" className={styles.all}>
        All reports
        <ArrowRight size={14} strokeWidth={1.5} aria-hidden="true" />
      </Link>
    </div>
  );
}
