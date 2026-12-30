import type { ClientReport } from '@platform/data';
import styles from './ReportCover.module.css';

/**
 * A report's first page, drawn: the publisher, a rule, the title and the
 * lines of a page. Most reports are web pages with no first page to show,
 * so every report gets the same drawn cover and the list reads as one set.
 * Decorative: the title beside it is the text a screen reader reads.
 */
export function ReportCover({
  report,
  size = 'md',
}: {
  report: Pick<ClientReport, 'title' | 'publisherName'>;
  size?: 'sm' | 'md' | 'lg';
}) {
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
