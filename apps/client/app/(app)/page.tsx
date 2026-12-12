import type { Metadata } from 'next';
import Link from 'next/link';
import type { Brief, IndicatorReading, Signal } from '@platform/data';
import { ChangeFigure } from '@/components/ChangeFigure';
import { EmptyDay } from '@/components/EmptyDay';
import { EditionSection, FindingList, Masthead, Stated } from '@/components/edition/Edition';
import { Freshness } from '@/components/Freshness';
import { Markdown } from '@/components/Markdown';
import {
  editionDate,
  editionDay,
  editionKey,
  editionLede,
  editionPath,
  previousBrief,
} from '@/lib/edition';
import { requireClientRepositories, readContext } from '@/lib/repositories';
import styles from './brief.module.css';

export const metadata: Metadata = { title: 'The Brief' };

/**
 * The Brief — the habit surface.
 *
 * Three states, and they are genuinely three rather than two:
 *
 *   no brief      nothing has ever published. A new account on day one.
 *   quiet day     a brief published and said nothing cleared the floor.
 *   populated     a brief published with findings under it.
 *
 * Collapsing the first two would tell a subscriber "nothing happened today" on
 * a day when the pipeline simply had not run, which is a different and much
 * worse statement. The repository keeps them apart — `null` versus
 * `isQuietDay` — so the page can too.
 *
 * Laid out as an edition: a dated masthead, named and numbered sections with a
 * margin rail saying how each was produced, and an end. Finite on purpose —
 * a subscriber should be able to finish it. A server component with no client
 * JS: the section chips are plain anchors. Spec:
 * `docs/features/client-app/edition-navigation-spec.md`.
 */
export default async function BriefPage() {
  const repositories = await requireClientRepositories();
  const ctx = readContext();

  // `indicators.latest` is one row per series — the figure and its change,
  // without the history behind them.
  const [brief, recent, series] = await Promise.all([
    repositories.brief.latest(ctx),
    repositories.brief.recent(ctx, 7),
    repositories.indicators.latest(ctx),
  ]);

  const previous = brief ? previousBrief(brief, recent) : null;

  // What changed is measured from the previous edition, so it needs one. With
  // no previous brief there is no "since", and the section is not shown at all
  // rather than shown with an invented window.
  const changes = previous
    ? await repositories.signals.list(ctx, { since: previous.publishedAt, limit: 20 })
    : null;

  const populated = brief !== null && !brief.isQuietDay;

  // Numbered as rendered, so a missing section leaves no gap in the count.
  const sections: Array<{ id: SectionId; chip: string }> = [];
  if (populated) sections.push({ id: 'report', chip: 'Report' });
  if (populated && brief.findings.length > 0) {
    sections.push({ id: 'findings', chip: `Findings ${brief.findings.length}` });
  }
  if (changes !== null) sections.push({ id: 'changes', chip: `Changes ${changes.length}` });
  if (series.length > 0) sections.push({ id: 'indicators', chip: 'Indicators' });
  const number = (id: SectionId) =>
    String(sections.findIndex((one) => one.id === id) + 1).padStart(2, '0');

  const date = brief ? editionDate(brief.publishedAt) : null;
  const lede = brief ? editionLede(brief, changes?.length ?? 0) : null;

  return (
    <>
      <Masthead date={date} title="The Brief" lede={lede} />

      {sections.length > 1 ? (
        <nav className={styles.chips} aria-label="Sections of this Brief">
          {sections.map((one) => (
            <a key={one.id} href={`#${one.id}`} className={styles.chip}>
              {one.chip}
            </a>
          ))}
        </nav>
      ) : null}

      {brief === null ? (
        <EmptyDay
          headline="No brief has published yet"
          detail={
            'This is not a quiet day — it is an empty one. Nothing has been published to your '
            + 'account so far. The first brief will appear here.'
          }
        />
      ) : brief.isQuietDay ? (
        <div className={styles.quiet}>
          <EmptyDay
            headline="Nothing cleared the materiality floor"
            detail={
              brief.narration
              || 'No movement in the monitored series or registers was material enough to report. '
                + 'That is a finding in itself, and it is the most common one.'
            }
            asAt={brief.publishedAt}
          />
        </div>
      ) : (
        <>
          <EditionSection id="report" number={number('report')} label="Report" margin={RAIL.report}>
            <Markdown>{brief.narration}</Markdown>
            {brief.findings.length === 0 ? (
              /* Narration without findings. Unusual, and stated rather than
                 hidden — a reader should be able to tell that the rows are
                 absent from the data rather than from the page. */
              <Stated>This brief carries narration without individual findings attached.</Stated>
            ) : null}
          </EditionSection>

          {brief.findings.length > 0 ? (
            <EditionSection id="findings" number={number('findings')} label="Findings" margin={RAIL.findings}>
              <FindingList
                findings={brief.findings}
                briefId={brief.id}
                briefDate={editionKey(brief)}
              />
            </EditionSection>
          ) : null}
        </>
      )}

      {changes !== null ? (
        <EditionSection id="changes" number={number('changes')} label="What changed" margin={RAIL.changes}>
          <WhatChanged signals={changes} />
        </EditionSection>
      ) : null}

      {series.length > 0 ? (
        <EditionSection id="indicators" number={number('indicators')} label="Indicators" margin={RAIL.indicators}>
          <IndicatorTable series={series} />
        </EditionSection>
      ) : null}

      {brief ? (
        <EndOfEdition brief={brief} recent={recent} />
      ) : (
        <RecentDays briefs={recent} />
      )}
    </>
  );
}

type SectionId = 'report' | 'findings' | 'changes' | 'indicators';

/**
 * How each section was produced, stated in the margin.
 *
 * Exact copy from the spec. The margin is where the edition says what it is
 * and is not.
 */
const RAIL: Record<SectionId, string> = {
  report: 'Narrated from the findings below. The narrator never sees raw series.',
  findings:
    'A finding appears only after it clears a materiality floor. On days when none does, '
    + 'the Brief says so.',
  changes:
    'Changes on the registers and provider pages Minute watches. Each row links to its source.',
  indicators: 'Shown in one colour. A rise is a figure, not news.',
};

/**
 * Register and provider-page changes since the previous edition.
 *
 * The transition is shown as states, never as a direction: no colour, no
 * arrow weight beyond the plain one. Each row goes to the signals page, which
 * carries the source.
 */
function WhatChanged({ signals }: { signals: Signal[] }) {
  if (signals.length === 0) {
    return (
      <Stated>No changes on the watched registers since the previous Brief.</Stated>
    );
  }

  return (
    <ul className={styles.changes}>
      {signals.map((signal) => (
        <li key={signal.id}>
          <Link href="/signals" className={styles.change}>
            <span className={styles.changeEntity}>{signal.entityName}</span>
            <span className={styles.changeType}>
              {signal.changeType.replace(/_/g, ' ')}
              {signal.isAbsenceSignal ? ', expected, not observed' : ''}
            </span>
            <span className={styles.transition}>
              {signal.previousState ? (
                <>
                  {signal.previousState} <span aria-label="changed to">→</span>{' '}
                </>
              ) : null}
              {signal.currentState}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * The latest figure of each series and its change since the previous
 * observation, as a table.
 *
 * The change was computed by a view and arrives as a string, so the browser
 * does no arithmetic. One colour and no arrows: a rise is a figure, not news.
 * On a phone the Change column folds under the figure, because four columns
 * do not fit 320px without breaking a number.
 */
function IndicatorTable({ series }: { series: IndicatorReading[] }) {
  return (
    <>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col" className={styles.colSeries}>
              Series
            </th>
            <th scope="col" className={`${styles.numeric} ${styles.colLatest}`}>
              Latest
            </th>
            <th scope="col" className={`${styles.numeric} ${styles.colChange}`}>
              Change
            </th>
            <th scope="col" className={styles.colAsAt}>
              As at
            </th>
          </tr>
        </thead>
        <tbody>
          {series.map((one) => (
              <tr key={one.key}>
                <th scope="row">{one.label}</th>
                <td className={`${styles.numeric} mono`}>
                  <span className={styles.figure}>{one.value}</span>
                  {one.unit ? <span className={styles.unit}> {one.unit}</span> : null}
                  <span className={styles.changeInline}>
                    <ChangeFigure change={one.change} absent="No change held" />
                  </span>
                </td>
                <td className={`${styles.numeric} ${styles.colChange}`}>
                  <ChangeFigure change={one.change} absent="—" />
                </td>
                <td>
                  <Freshness asAt={one.lastObservedAt} expectedCadenceDays={one.expectedCadenceDays} />
                </td>
              </tr>
          ))}
        </tbody>
      </table>
      <Link href="/indicators" className={styles.more}>
        All indicators
      </Link>
    </>
  );
}

/**
 * The end of the edition.
 *
 * A finite page says where it ends. It does not say when the next one
 * publishes: nothing in the data records a schedule, and a stated time that
 * slips is worse than none.
 */
function EndOfEdition({ brief, recent }: { brief: Brief; recent: Brief[] }) {
  const day = editionDay(brief.publishedAt);

  return (
    <footer className={styles.end}>
      <p className={styles.endLine}>
        {day ? `That's the Brief for ${day}.` : "That's the Brief."}
      </p>
      <RecentDays briefs={recent} currentId={brief.id} />
      <div className={styles.endLinks}>
        <Link href="/editions" className={styles.more}>
          All editions
        </Link>
        <Link href="/prepare" className={styles.more}>
          Open Prepare
        </Link>
      </div>
    </footer>
  );
}

/**
 * The last seven days, collapsed.
 *
 * Below the fold and behind a disclosure, per the spec. Quiet days are listed
 * rather than filtered out: a run of them is information, and a list that hides
 * them would make the week look busier than it was.
 */
function RecentDays({ briefs, currentId }: { briefs: Brief[]; currentId?: string }) {
  const earlier = briefs.filter((brief) => brief.id !== currentId);

  if (earlier.length === 0) return null;

  return (
    <section className={styles.recent}>
      <details>
        <summary className={styles.summary}>The last seven days ({earlier.length})</summary>
        <ul className={styles.recentList}>
          {earlier.map((brief) => (
            <li key={brief.id}>
              <Link href={editionPath(brief)} className={styles.recentItem}>
              <span className={styles.recentDate}>{brief.publishedAt.slice(0, 10)}</span>
              {brief.isQuietDay ? (
                <span className={styles.quietTag}>Quiet day</span>
              ) : (
                <span className={styles.recentSummary}>
                  {/* The first finding's own words, not a count. A row reading
                      "3 findings" tells a subscriber how much they missed
                      without telling them whether any of it mattered. */}
                  {brief.findings[0]?.headline || 'Narration only'}
                  {brief.findings.length > 1 ? (
                    <span className={styles.recentMore}>
                      {' '}
                      and {brief.findings.length - 1} more
                    </span>
                  ) : null}
                </span>
              )}
              </Link>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
