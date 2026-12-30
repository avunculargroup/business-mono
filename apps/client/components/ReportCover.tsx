import type { ClientReport } from '@platform/data';
import styles from './ReportCover.module.css';

/**
 * A report's first page. For a PDF whose page one rendered, the picture of it;
 * otherwise drawn: the publisher, a rule, the title and the lines of a page.
 * Both sit in the same A4 frame, so a list of the two kinds reads as one set.
 * Decorative: the title beside it is the text a screen reader reads.
 */
export function ReportCover({
  report,
  size = 'md',
}: {
  report: Pick<ClientReport, 'title' | 'publisherName'> & Partial<Pick<ClientReport, 'coverUrl'>>;
  size?: 'sm' | 'md' | 'lg';
}) {
  if (report.coverUrl) {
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
      <span className={styles.publisher}>{report.publisherName}</span>
      <span className={styles.rule} />
      <span className={styles.title}>{report.title}</span>
      <span className={styles.lines}>
        <span />
        <span />
        <span />
        <span />
        <span />
      </span>
    </span>
  );
}
