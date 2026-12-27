import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowUpRight } from 'lucide-react';
import type { LawEntry, LawSource } from '@platform/data';
import { CiteLaw } from '@/components/CiteLaw';
import { Freshness } from '@/components/Freshness';
import { LawStanding } from '@/components/LawStanding';
import { Markdown } from '@/components/Markdown';
import { allows } from '@/lib/client-editions';
import { requireClientEdition } from '@/lib/client-editions/resolve';
import { KIND_LABEL, KIND_SINGULAR, datedLine, lawDate } from '@/lib/law';
import { requireClientRepositories, readContext } from '@/lib/repositories';
import { noteVisit } from '@/lib/usage';
import styles from '../law.module.css';

export const metadata: Metadata = { title: 'Law and rulings' };

/**
 * One entry: where it stands, what it decided or provides, what it leaves
 * open, how it got here and where to read it, with the general-information
 * line, the review dates and Cite in a pack in the rail.
 *
 * Sources open in a new tab and are always the primary or official source,
 * which the database checks against its list of hosts. The summary is Minute's;
 * the line under the sources says the source is the authority.
 */
export default async function LawEntryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [repositories, edition] = await Promise.all([
    requireClientRepositories(),
    requireClientEdition(),
  ]);
  noteVisit(repositories, 'law');
  const entry = await repositories.law.entry(readContext(), slug);
  if (!entry) notFound();

  const notes = edition.copy.notes;
  const primary = entry.sources.find((source) => source.isPrimary) ?? null;
  const canCite = allows(edition, 'prepare');

  return (
    <div className={styles.entryLayout}>
      <article className={styles.entry}>
        <p className={styles.crumb}>
          <Link href="/law">Law and rulings</Link>
          <span aria-hidden="true"> / </span>
          <Link href={`/law?kind=${entry.kind}`}>{KIND_LABEL[entry.kind]}</Link>
        </p>
        <h1 className={styles.entryTitle}>{entry.title}</h1>
        <p className={styles.entryCitation}>{entry.citation}</p>
        <p className={styles.entryMeta}>{datedLine(entry)}</p>

        <p className={styles.standingLine}>
          <LawStanding standing={entry.standing} />
          {standingDetail(entry)}
        </p>

        <p className={styles.entrySummary}>{entry.summary}</p>

        {entry.body ? (
          <section aria-labelledby="provides" className={styles.part}>
            <h2 id="provides" className={styles.partTitle}>
              {entry.kind === 'legislation' ? 'What it provides' : 'What it decided'}
            </h2>
            <div className={styles.body}>
              <Markdown>{entry.body}</Markdown>
            </div>
          </section>
        ) : null}

        {entry.stillOpen ? (
          <section aria-labelledby="open" className={styles.part}>
            <h2 id="open" className={styles.partTitle}>
              What is still open
            </h2>
            <div className={styles.body}>
              <Markdown>{entry.stillOpen}</Markdown>
            </div>
          </section>
        ) : null}

        {entry.history.length > 0 ? (
          <section aria-labelledby="history" className={styles.part}>
            <h2 id="history" className={styles.partTitle}>
              {entry.kind === 'legislation' ? 'Changes' : 'How it got here'}
            </h2>
            <ol className={styles.history}>
              {entry.history.map((event) => (
                <li key={`${event.on}:${event.note}`}>
                  <span className={styles.historyDate}>{lawDate(event.on) ?? event.on}</span>
                  {event.note}
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        {entry.sources.length > 0 ? (
          <section aria-labelledby="sources" className={styles.part}>
            <h2 id="sources" className={styles.partTitle}>
              Read the source
            </h2>
            <ul className={styles.sources}>
              {entry.sources.map((source) => (
                <SourceRow key={source.url} source={source} kind={entry.kind} />
              ))}
            </ul>
            <p className={styles.sourcesNote}>{notes.lawSources}</p>
          </section>
        ) : null}

        {entry.related.length > 0 ? (
          <section aria-labelledby="related" className={styles.part}>
            <h2 id="related" className={styles.partTitle}>
              Related
            </h2>
            <ul className={styles.related}>
              {entry.related.map((one) => (
                <li key={one.slug}>
                  <Link href={`/law/${one.slug}`} className={styles.relatedChip}>
                    {KIND_SINGULAR[one.kind]}: {one.title}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </article>

      <aside className={styles.rail}>
        {canCite ? <CiteLaw item={toItem(entry)} sourceUrl={primary?.url ?? null} /> : null}
        <p>{notes.lawEntry}</p>
        <dl className={styles.facts}>
          {entry.standingCheckedAt ? (
            <>
              <dt>Standing checked</dt>
              <dd>
                <Freshness asAt={entry.standingCheckedAt} />
              </dd>
            </>
          ) : null}
          {entry.lastReviewedAt ? (
            <>
              <dt>Reviewed</dt>
              <dd>
                <Freshness asAt={entry.lastReviewedAt} />
              </dd>
            </>
          ) : null}
          {entry.standingCheckDue ? (
            <>
              <dt>Next check</dt>
              <dd>{lawDate(entry.standingCheckDue) ?? entry.standingCheckDue}</dd>
            </>
          ) : null}
        </dl>
      </aside>
    </div>
  );
}

/** The line beside the standing: its note, or for legislation the compilation and start date. */
function standingDetail(entry: LawEntry): string | null {
  const parts: string[] = [];
  if (entry.standingNote) parts.push(entry.standingNote);
  if (entry.kind === 'legislation') {
    if (entry.standing === 'not_yet_in_force' && entry.inForceFrom && !entry.standingNote) {
      parts.push(`Commences ${lawDate(entry.inForceFrom) ?? entry.inForceFrom}.`);
    }
    if (entry.compilation) parts.push(`Checked against ${entry.compilation}.`);
  }
  return parts.length > 0 ? parts.join(' ') : null;
}

/** The index fields, which is what a pack keeps of a cited entry. */
function toItem(entry: LawEntry) {
  return {
    slug: entry.slug,
    kind: entry.kind,
    title: entry.title,
    citation: entry.citation,
    authority: entry.authority,
    datedOn: entry.datedOn,
    summary: entry.summary,
    standing: entry.standing,
    standingNote: entry.standingNote,
    standingCheckedAt: entry.standingCheckedAt,
    aliases: entry.aliases,
  };
}

function SourceRow({ source, kind }: { source: LawSource; kind: LawEntry['kind'] }) {
  const host = hostOf(source.url);
  const label = source.isPrimary
    ? kind === 'legislation'
      ? 'Legislation'
      : kind === 'ruling'
        ? 'Ruling'
        : 'Judgment'
    : 'Related source';

  return (
    <li>
      <a href={source.url} target="_blank" rel="noreferrer noopener" className={styles.source}>
        <span className={styles.sourceKind}>{label}</span>
        <span className={styles.sourceTitle}>
          {source.title}
          <ArrowUpRight size={14} strokeWidth={1.5} aria-hidden="true" />
        </span>
        <span className={styles.sourceName}>
          {source.sourceName}
          {host ? ` · opens ${host}` : null}
          <span className={styles.visuallyHidden}> (opens in a new tab)</span>
        </span>
      </a>
    </li>
  );
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return null;
  }
}
