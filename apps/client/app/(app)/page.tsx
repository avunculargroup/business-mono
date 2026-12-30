import type { Metadata } from 'next';
import Link from 'next/link';
import type { Brief, BriefHeadlines, ClientBriefSection, IndicatorReading, Signal } from '@platform/data';
import { ChangeFigure } from '@/components/ChangeFigure';
import { EmptyDay } from '@/components/EmptyDay';
import { BriefFeedback } from '@/components/feedback/BriefFeedback';
import { EditionSection, FindingList, Masthead, Stated } from '@/components/edition/Edition';
import { GlossaryChips } from '@/components/edition/GlossaryChips';
import { InTheNews } from '@/components/edition/InTheNews';
import { LatestReports } from '@/components/edition/LatestReports';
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
import { allows } from '@/lib/client-editions';
import { requireClientEdition } from '@/lib/client-editions/resolve';
import { glossaryTermsFor } from '@/lib/glossary';
import { lawEntriesFor } from '@/lib/law';
import { BRIEF_REPORTS, isNewReport } from '@/lib/reports';
import { requireClientRepositories, readContext } from '@/lib/repositories';
import { noteVisit } from '@/lib/usage';
import { signalLabel } from '@/lib/signals';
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
  const [repositories, edition] = await Promise.all([
    requireClientRepositories(),
    requireClientEdition(),
  ]);
  noteVisit(repositories, 'brief');
  const ctx = readContext();
  const rail = edition.copy.briefMargin;
  const empty = edition.copy.emptyStates;
  const notes = edition.copy.notes;

  // `indicators.latest` is one row per series — the figure and its change,
  // without the history behind them.
  // The glossary and law and rulings are niceties on this page: a failed
  // read costs the chips, never the Brief.
  const [brief, recent, series, headlines, terms, law, reports] = await Promise.all([
    repositories.brief.latest(ctx),
    repositories.brief.recent(ctx, 7),
    repositories.indicators.latest(ctx),
    repositories.brief.headlines(ctx),
    allows(edition, 'glossary') ? repositories.glossary.terms(ctx).catch(() => []) : [],
    allows(edition, 'law') ? repositories.law.entries(ctx, edition.key).catch(() => []) : [],
    // Reports are a nicety here too: a failed read costs the section.
    allows(edition, 'reports')
      ? repositories.reports.list(ctx, { limit: BRIEF_REPORTS }).catch(() => [])
      : [],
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
  // In the news comes first and is always shown: every one of its states has
  // a line to say, and a section that vanishes reads as one never there.
  const sections: Array<{ id: SectionId; chip: string }> = [{ id: 'news', chip: 'In the news' }];
  // The latest reports, whatever day they came: a section that only shows on
  // a day with something new would read as one that was never there.
  const now = new Date(ctx.asOf ?? Date.now());
  if (reports.length > 0) {
    const fresh = reports.filter((report) => isNewReport(report, now)).length;
    sections.push({ id: 'reports', chip: fresh > 0 ? `Reports ${fresh} new` : 'Reports' });
  }
  if (populated) sections.push({ id: 'report', chip: 'Report' });
  if (populated && brief.findings.length > 0) {
    sections.push({ id: 'findings', chip: `Findings ${brief.findings.length}` });
  }
  if (changes !== null) sections.push({ id: 'changes', chip: `Changes ${changes.length}` });
  if (series.length > 0) sections.push({ id: 'indicators', chip: 'Indicators' });
  const number = (id: SectionId) =>
    String(sections.findIndex((one) => one.id === id) + 1).padStart(2, '0');

  // The terms each section uses, read off what the section shows.
  const glossary = {
    news: glossaryTermsFor(terms, {
      texts: headlines.state === 'populated' ? newsTexts(headlines) : [],
      slugs: headlines.state === 'populated' ? headlines.headlines.flatMap((one) => one.glossarySlugs ?? []) : [],
    }),
    report: glossaryTermsFor(terms, { texts: populated ? [brief.narration] : [] }),
    findings: glossaryTermsFor(terms, {
      texts: populated ? brief.findings.flatMap((one) => [one.headline, one.detail]) : [],
      metricKeys: populated ? brief.findings.map((one) => one.metricKey) : [],
    }),
    indicators: glossaryTermsFor(terms, { metricKeys: series.map((one) => one.key) }),
  };

  // The legislation, rulings and cases each section names, by alias.
  const laws = {
    news: lawEntriesFor(law, {
      texts: headlines.state === 'populated' ? newsTexts(headlines) : [],
    }),
    report: lawEntriesFor(law, { texts: populated ? [brief.narration] : [] }),
    findings: lawEntriesFor(law, {
      texts: populated ? brief.findings.flatMap((one) => [one.headline, one.detail]) : [],
    }),
  };

  // The Brief's one question, if it has one today: a quiet line under one
  // section or a question at its end. Which, and how often, is decided on the
  // device (lib/feedback.ts). Only a published Brief asks.
  // Reports take no feedback line: they are other publishers' work.
  const sectionIds = sections
    .map((one) => one.id)
    .filter((id): id is ClientBriefSection => id !== 'reports');
  const ask = (slot: ClientBriefSection | 'end') =>
    brief ? <BriefFeedback briefId={brief.id} sections={sectionIds} slot={slot} /> : null;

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

      <EditionSection id="news" number={number('news')} label="In the news" margin={rail.news}>
        <InTheNews headlines={headlines} quietLine={notes.headlinesQuiet} notYetLine={notes.headlinesNotYet} />
        <GlossaryChips label="news" chips={glossary.news} law={laws.news} />
        {ask('news')}
      </EditionSection>

      {reports.length > 0 ? (
        <EditionSection id="reports" number={number('reports')} label="Reports" margin={rail.reports}>
          <LatestReports reports={reports} now={now} />
        </EditionSection>
      ) : null}

      {brief === null ? (
        <EmptyDay headline={empty.briefNone.headline} detail={empty.briefNone.detail} />
      ) : brief.isQuietDay ? (
        <div className={styles.quiet}>
          <EmptyDay
            headline={empty.briefQuiet.headline}
            detail={brief.narration || empty.briefQuiet.detail}
            asAt={brief.publishedAt}
          />
        </div>
      ) : (
        <>
          <EditionSection id="report" number={number('report')} label="Report" margin={rail.report}>
            <Markdown>{brief.narration}</Markdown>
            {brief.findings.length === 0 ? (
              /* Narration without findings. Unusual, and stated rather than
                 hidden — a reader should be able to tell that the rows are
                 absent from the data rather than from the page. */
              <Stated>{notes.reportWithoutFindings}</Stated>
            ) : null}
            <GlossaryChips label="report" chips={glossary.report} law={laws.report} />
            {ask('report')}
          </EditionSection>

          {brief.findings.length > 0 ? (
            <EditionSection id="findings" number={number('findings')} label="Findings" margin={rail.findings}>
              <FindingList
                findings={brief.findings}
                briefId={brief.id}
                briefDate={editionKey(brief)}
              />
              <GlossaryChips label="findings" chips={glossary.findings} law={laws.findings} />
              {ask('findings')}
            </EditionSection>
          ) : null}
        </>
      )}

      {changes !== null ? (
        <EditionSection id="changes" number={number('changes')} label="What changed" margin={rail.changes}>
          <WhatChanged signals={changes} none={notes.briefNoChanges} />
          {ask('changes')}
        </EditionSection>
      ) : null}

      {series.length > 0 ? (
        <EditionSection id="indicators" number={number('indicators')} label="Indicators" margin={rail.indicators}>
          <IndicatorTable series={series} />
          <GlossaryChips label="indicators" chips={glossary.indicators} />
          {ask('indicators')}
        </EditionSection>
      ) : null}

      {ask('end')}

      {brief ? (
        <EndOfEdition brief={brief} recent={recent} />
      ) : (
        <RecentDays briefs={recent} />
      )}
    </>
  );
}

type SectionId = 'news' | 'reports' | 'report' | 'findings' | 'changes' | 'indicators';

/** What In the news shows in words: its titles, and the quote when there is one. */
function newsTexts(headlines: Extract<BriefHeadlines, { state: 'populated' }>): string[] {
  const titles = headlines.headlines.map((one) => one.title);
  return headlines.quote ? [...titles, headlines.quote.text] : titles;
}

/**
 * How each section was produced, stated in the margin.
 *
 * Exact copy from the spec. The margin is where the edition says what it is
 * and is not.
 */
/**
 * Register and provider-page changes since the previous edition.
 *
 * The transition is shown as states, never as a direction: no colour, no
 * arrow weight beyond the plain one. Each row goes to the signals page, which
 * carries the source.
 */
function WhatChanged({ signals, none }: { signals: Signal[]; none: string }) {
  if (signals.length === 0) {
    return <Stated>{none}</Stated>;
  }

  return (
    <ul className={styles.changes}>
      {signals.map((signal) => (
        <li key={signal.id}>
          <Link href="/signals" className={styles.change}>
            <span className={styles.changeEntity}>{signal.entityName}</span>
            <span className={styles.changeType}>
              {signalLabel(signal.changeType)}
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
              Indicator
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
                  {brief.findings[0]?.headline || 'Summary only'}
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
