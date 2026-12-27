import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EmptyDay } from '@/components/EmptyDay';
import { EditionSection, FindingList, Masthead, Stated } from '@/components/edition/Edition';
import { GlossaryChips } from '@/components/edition/GlossaryChips';
import { Markdown } from '@/components/Markdown';
import { editionDate, editionDay, editionLede, isEditionKey } from '@/lib/edition';
import { allows } from '@/lib/client-editions';
import { requireClientEdition } from '@/lib/client-editions/resolve';
import { glossaryTermsFor } from '@/lib/glossary';
import { lawEntriesFor } from '@/lib/law';
import { requireClientRepositories, readContext } from '@/lib/repositories';
import { noteVisit } from '@/lib/usage';
import styles from './edition.module.css';

export const metadata: Metadata = { title: 'Edition' };

/**
 * One past Brief, as it was published.
 *
 * The Report and the Findings, exactly as the report row holds them. What
 * changed and the indicator table are not shown: both are read live, and
 * rebuilding them as at a past date would be a reconstruction presented as the
 * edition. The margin says so, once, so their absence reads as a decision.
 *
 * A malformed date or a day with no published report is a 404 rather than an
 * empty page: there is no edition at that address. Spec:
 * `docs/features/client-app/editions-spec.md`.
 */
export default async function EditionPage({
  params,
}: {
  params: Promise<{ date: string }>;
}) {
  const { date } = await params;
  if (!isEditionKey(date)) notFound();

  const [repositories, edition] = await Promise.all([
    requireClientRepositories(),
    requireClientEdition(),
  ]);
  noteVisit(repositories, 'editions');
  const ctx = readContext();
  // Read today, not stored with the edition, so a term published since links
  // from every past edition that used it. A failed read costs the chips only.
  const [brief, terms, law] = await Promise.all([
    repositories.brief.byDate(ctx, date),
    allows(edition, 'glossary') ? repositories.glossary.terms(ctx).catch(() => []) : [],
    allows(edition, 'law') ? repositories.law.entries(ctx, edition.key).catch(() => []) : [],
  ]);
  if (!brief) notFound();

  const margin = edition.copy.pastEditionMargin;

  const day = editionDay(brief.publishedAt);
  const populated = !brief.isQuietDay;
  const glossary = {
    report: glossaryTermsFor(terms, { texts: populated ? [brief.narration] : [] }),
    findings: glossaryTermsFor(terms, {
      texts: brief.findings.flatMap((one) => [one.headline, one.detail]),
      metricKeys: brief.findings.map((one) => one.metricKey),
    }),
  };
  const laws = {
    report: lawEntriesFor(law, { texts: populated ? [brief.narration] : [] }),
    findings: lawEntriesFor(law, {
      texts: brief.findings.flatMap((one) => [one.headline, one.detail]),
    }),
  };

  return (
    <>
      <Masthead
        date={editionDate(brief.publishedAt)}
        title="The Brief"
        // Changes are not reconstructed for a past edition, so the lede counts
        // findings only.
        lede={editionLede(brief, 0)}
      />

      {populated ? (
        <>
          <EditionSection id="report" number="01" label="Report" margin={margin.report}>
            <Markdown>{brief.narration}</Markdown>
            {brief.findings.length === 0 ? (
              <Stated>{edition.copy.notes.reportWithoutFindings}</Stated>
            ) : null}
            <GlossaryChips label="report" chips={glossary.report} law={laws.report} />
          </EditionSection>

          {brief.findings.length > 0 ? (
            <EditionSection
              id="findings"
              number="02"
              label="Findings"
              margin={margin.findings}
            >
              <FindingList findings={brief.findings} briefId={brief.id} briefDate={date} />
              <GlossaryChips label="findings" chips={glossary.findings} law={laws.findings} />
            </EditionSection>
          ) : null}
        </>
      ) : (
        <div className={styles.quiet}>
          <EmptyDay
            headline={edition.copy.emptyStates.pastQuiet.headline}
            detail={brief.narration || edition.copy.emptyStates.pastQuiet.detail}
            asAt={brief.publishedAt}
          />
          <p className={styles.note}>{margin.report}</p>
        </div>
      )}

      <footer className={styles.end}>
        <p className={styles.endLine}>
          {day ? `That's the Brief for ${day}.` : "That's the Brief."}
        </p>
        <div className={styles.endLinks}>
          <Link href="/editions" className={styles.more}>
            All editions
          </Link>
          <Link href="/" className={styles.more}>
            Today&apos;s Brief
          </Link>
        </div>
      </footer>
    </>
  );
}

