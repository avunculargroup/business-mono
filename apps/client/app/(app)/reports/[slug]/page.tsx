import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowUpRight } from 'lucide-react';
import { GlossaryChips } from '@/components/edition/GlossaryChips';
import { NewTag } from '@/components/NewTag';
import { ReportCover } from '@/components/ReportCover';
import { allows } from '@/lib/client-editions';
import { requireClientEdition } from '@/lib/client-editions/resolve';
import { glossaryTermsFor } from '@/lib/glossary';
import { lawDate } from '@/lib/law';
import { formatLine, isNewReport, melbourneDay } from '@/lib/reports';
import { requireClientRepositories, readContext } from '@/lib/repositories';
import { noteVisit } from '@/lib/usage';
import styles from '../reports.module.css';

export const metadata: Metadata = { title: 'Reports' };

/**
 * One report: its cover, our summary and key points, and the button to read
 * it on the publisher's site. The link always goes to the publisher's page:
 * Minute never serves a copy of someone else's report. The rail says the
 * words here are ours and dates them.
 */
export default async function ReportPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [repositories, edition] = await Promise.all([
    requireClientRepositories(),
    requireClientEdition(),
  ]);
  noteVisit(repositories, 'reports');
  const ctx = readContext();
  const now = new Date(ctx.asOf ?? Date.now());

  const report = await repositories.reports.bySlug(ctx, slug);
  if (!report) notFound();

  // A nicety: a failed read costs the chips or the shelf, never the report.
  const [terms, all] = await Promise.all([
    allows(edition, 'glossary') ? repositories.glossary.terms(ctx).catch(() => []) : [],
    repositories.reports.list(ctx).catch(() => []),
  ]);
  const chips = glossaryTermsFor(terms, { texts: [report.summary, ...report.keyPoints] });
  const more = all
    .filter((one) => one.publisherName === report.publisherName && one.slug !== report.slug)
    .slice(0, 3);
  const host = hostOf(report.sourceUrl);
  const published = lawDate(report.publishedOn);
  const added = lawDate(melbourneDay(report.addedAt));

  return (
    <>
      <div className={styles.entryLayout}>
        <article className={styles.entry}>
          <p className={styles.crumb}>
            <Link href="/reports">Reports</Link>
            <span aria-hidden="true"> / </span>
            <Link href={`/reports?publisher=${encodeURIComponent(report.publisherName)}`}>
              {report.publisherName}
            </Link>
          </p>

          <div className={styles.entryHead}>
            <ReportCover report={report} size="lg" />
            <div className={styles.entryHeadText}>
              <p className={styles.eyebrow}>
                {isNewReport(report, now) ? <NewTag /> : null}
                {report.kind}
              </p>
              <h1 className={styles.entryTitle}>{report.title}</h1>
              <p className={styles.meta}>
                {report.publisherName}
                {published ? ` · Published ${published}` : null}
              </p>
              <a
                href={report.sourceUrl}
                target="_blank"
                rel="noreferrer noopener"
                className={styles.readButton}
              >
                {host ? `Read it on ${host}` : 'Read the report'}
                <ArrowUpRight size={16} strokeWidth={1.5} aria-hidden="true" />
                <span className={styles.visuallyHidden}> (opens in a new tab)</span>
              </a>
            </div>
          </div>

          <section aria-labelledby="summary" className={styles.part}>
            <h2 id="summary" className={styles.partTitle}>
              Our summary
            </h2>
            <p className={styles.entrySummary}>{report.summary}</p>
          </section>

          {report.keyPoints.length > 0 ? (
            <section aria-labelledby="points" className={styles.part}>
              <h2 id="points" className={styles.partTitle}>
                Key points
              </h2>
              <ul className={styles.points}>
                {report.keyPoints.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </section>
          ) : null}

          <GlossaryChips label="report" chips={chips} />
        </article>

        <aside className={styles.rail}>
          <p>{edition.copy.notes.reportEntry}</p>
          <dl className={styles.facts}>
            <dt>Publisher</dt>
            <dd>{report.publisherName}</dd>
            {published ? (
              <>
                <dt>Published</dt>
                <dd>{published}</dd>
              </>
            ) : null}
            {added ? (
              <>
                <dt>In Minute</dt>
                <dd>{added}</dd>
              </>
            ) : null}
            <dt>Format</dt>
            <dd>{formatLine(report)}</dd>
          </dl>
        </aside>
      </div>

      {more.length > 0 ? (
        <section aria-labelledby="more" className={styles.more}>
          <h2 id="more" className={styles.groupTitle}>
            More from {report.publisherName}
          </h2>
          <ul className={styles.shelf}>
            {more.map((one) => (
              <li key={one.slug}>
                <Link href={`/reports/${one.slug}`} className={styles.card}>
                  <ReportCover report={one} size="md" />
                  <span className={styles.cardTitle}>{one.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return null;
  }
}
