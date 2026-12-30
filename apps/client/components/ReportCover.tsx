import type { ClientReport } from '@platform/data';
import styles from './ReportCover.module.css';

/**
 * A report's first page, in one A4 frame whatever the report, so a list reads
 * as one set:
 * - page: page one of a PDF, filling the frame;
 * - share: a web page's link-preview image across the top, then the drawn
 *   publisher, rule and title under it;
 * - otherwise drawn: the publisher, a rule, the title and the lines of a page.
 * Decorative: the title beside it is the text a screen reader reads.
 */
export function ReportCover({
  report,
  size = 'md',
}: {
  report: Pick<ClientReport, 'title' | 'publisherName'> & Partial<Pick<ClientReport, 'coverUrl' | 'coverKind'>>;
  size?: 'sm' | 'md' | 'lg';
}) {
  const share = report.coverKind === 'share' && report.coverUrl ? report.coverUrl : null;
  if (report.coverUrl && report.coverKind === 'page') {
    return (
      <span className={`${styles.cover} ${styles.page} ${styles[size]}`} aria-hidden="true">
        {/* A short-lived signed link, so next/image's cache would outlive it. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={styles.image} src={report.coverUrl} alt="" loading="lazy" decoding="async" />
      </span>
    );
  }
  return (
    <span className={`${styles.cover} ${styles[size]}`} aria-hidden="true">
      {share ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className={styles.band} src={share} alt="" loading="lazy" decoding="async" />
      ) : null}
      <span className={styles.publisher}>{report.publisherName}</span>
      <span className={styles.rule} />
      <span className={styles.title}>{report.title}</span>
      <span className={styles.lines}>
        <span />
        <span />
        <span />
        {share ? null : (
          <>
            <span />
            <span />
          </>
        )}
      </span>
    </span>
  );
}
