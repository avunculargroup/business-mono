import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EmptyDay } from '@/components/EmptyDay';
import { EditionSection, FindingList, Masthead, Stated } from '@/components/edition/Edition';
import { Markdown } from '@/components/Markdown';
import { editionDate, editionDay, editionLede, isEditionKey } from '@/lib/edition';
import { requireClientRepositories, readContext } from '@/lib/repositories';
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

  const repositories = await requireClientRepositories();
  const brief = await repositories.brief.byDate(readContext(), date);
  if (!brief) notFound();

  const day = editionDay(brief.publishedAt);
  const populated = !brief.isQuietDay;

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
          <EditionSection id="report" number="01" label="Report" margin={MARGIN}>
            <Markdown>{brief.narration}</Markdown>
            {brief.findings.length === 0 ? (
              <Stated>This brief carries narration without individual findings attached.</Stated>
            ) : null}
          </EditionSection>

          {brief.findings.length > 0 ? (
            <EditionSection
              id="findings"
              number="02"
              label="Findings"
              margin="A finding appears only after it clears a materiality floor."
            >
              <FindingList findings={brief.findings} briefId={brief.id} briefDate={date} />
            </EditionSection>
          ) : null}
        </>
      ) : (
        <div className={styles.quiet}>
          <EmptyDay
            headline="Nothing cleared the materiality floor"
            detail={
              brief.narration
              || 'No movement in the monitored series or registers was material enough to report.'
            }
            asAt={brief.publishedAt}
          />
          <p className={styles.note}>{MARGIN}</p>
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

const MARGIN =
  'As published on this date. What changed and the indicators are not reconstructed for '
  + 'past editions.';
