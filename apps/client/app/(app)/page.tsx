import type { Metadata } from 'next';
import Link from 'next/link';
import type { Brief, Finding, IndicatorReading, Signal } from '@platform/data';
import { ChangeFigure } from '@/components/ChangeFigure';
import { EmptyDay } from '@/components/EmptyDay';
import { Freshness } from '@/components/Freshness';
import { Markdown } from '@/components/Markdown';
import { editionDate, editionDay, editionLede, previousBrief } from '@/lib/edition';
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
      <header className={styles.masthead}>
        {date ? <p className={styles.eyebrow}>{date}</p> : null}
        <h1 className={styles.title}>The Brief</h1>
        {lede ? <p className={styles.lede}>{lede}</p> : null}
      </header>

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
          <EditionSection id="report" number={number('report')} label="Report">
            <Markdown>{brief.narration}</Markdown>
            {brief.findings.length === 0 ? (
              /* Narration without findings. Unusual, and stated rather than
                 hidden — a reader should be able to tell that the rows are
                 absent from the data rather than from the page. */
              <p className={styles.stated}>
                This brief carries narration without individual findings attached.
              </p>
            ) : null}
          </EditionSection>

          {brief.findings.length > 0 ? (
            <EditionSection id="findings" number={number('findings')} label="Findings">
              <ul className={styles.findings}>
                {brief.findings.map((finding) => (
                  <FindingRow key={finding.id} finding={finding} />
                ))}
              </ul>
            </EditionSection>
          ) : null}
        </>
      )}

      {changes !== null ? (
        <EditionSection id="changes" number={number('changes')} label="What changed">
          <WhatChanged signals={changes} />
        </EditionSection>
      ) : null}

      {series.length > 0 ? (
        <EditionSection id="indicators" number={number('indicators')} label="Indicators">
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
 * Exact copy from the spec. The rail is where the edition says what it is and
 * is not, next to the thing it describes rather than in a footer nobody reads.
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

function EditionSection({
  id,
  number,
  label,
  children,
}: {
  id: SectionId;
  number: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className={styles.section} aria-labelledby={`${id}-heading`}>
      <div className={styles.body}>
        <h2 id={`${id}-heading`} className={styles.label}>
          {number} · {label}
        </h2>
        {children}
      </div>
      <p className={styles.margin}>{RAIL[id]}</p>
    </section>
  );
}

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
      <p className={styles.stated}>No changes on the watched registers since the previous Brief.</p>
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
      <Link href="/prepare" className={styles.more}>
        Open Prepare
      </Link>
    </footer>
  );
}

/**
 * How a provenance basis reads to a subscriber.
 *
 * The contract's three words are precise and none of them explains itself on a
 * card. "Derived" in particular has to say whose derivation it is: a figure
 * this platform computed from a provider's series is a different kind of claim
 * from one the provider published, and the rail is where that distinction is
 * either made or lost.
 */
const BASIS_LABEL: Record<Finding['provenance'][number]['basis'], string> = {
  reported: 'as published',
  observed: 'observed',
  derived: 'computed from this source',
};

function FindingRow({ finding }: { finding: Finding }) {
  return (
    <li className={styles.finding}>
      <div className={styles.findingHead}>
        {/* The type as a neutral label. Never coloured by direction — a
            threshold crossing is an event, not news. */}
        <span className={styles.type}>{finding.findingType}</span>
        <span className={styles.asAt}>
          As at <span className="mono">{finding.asAt || 'not stated'}</span>
        </span>
      </div>

      <h3 className={styles.headline}>
        {finding.headline || 'This finding was stored without a description'}
      </h3>

      {finding.detail ? <p className={styles.detail}>{finding.detail}</p> : null}

      {/* The measurement, not a sentence about it. A subscriber paying to be
          told what changed is owed the figure and the distribution it was
          judged against; without them the card is an assertion. */}
      {finding.evidence.length > 0 ? (
        <dl className={styles.evidence}>
          {finding.evidence.map((row, index) => (
            <div key={`${finding.id}-e${index}`} className={styles.evidenceRow}>
              <dt className={styles.evidenceLabel}>{row.label}</dt>
              <dd className={styles.evidenceValue}>{row.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      <div className={styles.rail}>
        {finding.provenance.length === 0 ? (
          /* Absence is a fact. A finding with no source says so rather than
             rendering an empty rail that reads as "no rail needed". */
          <span>Source not attached</span>
        ) : (
          finding.provenance.map((source, index) => (
            <span key={`${finding.id}-p${index}`}>
              {source.sourceUrl ? (
                <a href={source.sourceUrl} target="_blank" rel="noreferrer noopener">
                  {source.sourceName}
                </a>
              ) : (
                source.sourceName
              )}
              {' · '}
              {BASIS_LABEL[source.basis]}
            </span>
          ))
        )}
      </div>
    </li>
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
            <li key={brief.id} className={styles.recentItem}>
              <span className={styles.recentDate}>{brief.publishedAt}</span>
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
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
