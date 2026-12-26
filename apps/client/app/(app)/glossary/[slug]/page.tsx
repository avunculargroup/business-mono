import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowUpRight, Play } from 'lucide-react';
import type { GlossaryLink } from '@platform/data';
import { Freshness } from '@/components/Freshness';
import { Markdown } from '@/components/Markdown';
import { requireClientEdition } from '@/lib/client-editions/resolve';
import { CATEGORY_LABEL, checkedDate } from '@/lib/glossary';
import { requireClientRepositories, readContext } from '@/lib/repositories';
import { noteVisit } from '@/lib/usage';
import styles from '../glossary.module.css';

export const metadata: Metadata = { title: 'Glossary' };

const KIND_LABEL: Record<GlossaryLink['kind'], string> = {
  article: 'Article',
  video: 'Video',
  paper: 'Paper',
};

/**
 * One term: a summary, the body, other publishers' explainers and related
 * terms, with the general-information line and the review date in the rail.
 *
 * Explainers open in a new tab and are marked as other publishers' work. A
 * video is a link out to where it is hosted, never an embedded player, so no
 * third-party player sets cookies inside Minute. Only links a founder approved
 * reach this page; the date each one was checked is shown under the list.
 */
export default async function GlossaryEntryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [repositories, edition] = await Promise.all([
    requireClientRepositories(),
    requireClientEdition(),
  ]);
  noteVisit(repositories, 'glossary');
  const entry = await repositories.glossary.entry(readContext(), slug);
  if (!entry) notFound();

  const notes = edition.copy.notes;
  const checked = latestChecked(entry.links);

  return (
    <div className={styles.entryLayout}>
      <article className={styles.entry}>
        <p className={styles.crumb}>
          <Link href="/glossary">Glossary</Link>
          <span aria-hidden="true"> / </span>
          <span>{CATEGORY_LABEL[entry.category]}</span>
        </p>
        <h1 className={styles.entryTitle}>{entry.term}</h1>
        <p className={styles.entrySummary}>{entry.summary}</p>

        {entry.body ? (
          <div className={styles.body}>
            <Markdown>{entry.body}</Markdown>
          </div>
        ) : null}

        {entry.metricKeys.length > 0 ? (
          <section aria-labelledby="where" className={styles.part}>
            <h2 id="where" className={styles.partTitle}>
              Where it appears in Minute
            </h2>
            <p>
              On <Link href="/indicators">Indicators</Link>, and on any Brief whose findings use
              it.
            </p>
          </section>
        ) : null}

        {entry.links.length > 0 ? (
          <section aria-labelledby="explainers" className={styles.part}>
            <h2 id="explainers" className={styles.partTitle}>
              Explainers
            </h2>
            <ul className={styles.links}>
              {entry.links.map((link) => (
                <ExplainerRow key={link.url} link={link} />
              ))}
            </ul>
            <p className={styles.linksNote}>
              {notes.glossaryLinks}
              {checked ? ` Last checked ${checked}.` : null}
            </p>
          </section>
        ) : null}

        {entry.related.length > 0 ? (
          <section aria-labelledby="related" className={styles.part}>
            <h2 id="related" className={styles.partTitle}>
              Related terms
            </h2>
            <ul className={styles.related}>
              {entry.related.map((one) => (
                <li key={one.slug}>
                  <Link href={`/glossary/${one.slug}`} className={styles.relatedChip}>
                    {one.term}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </article>

      <aside className={styles.rail}>
        <p>{notes.glossaryEntry}</p>
        {entry.lastReviewedAt ? (
          <p>
            Reviewed <Freshness asAt={entry.lastReviewedAt} />
          </p>
        ) : null}
      </aside>
    </div>
  );
}

function ExplainerRow({ link }: { link: GlossaryLink }) {
  const host = hostOf(link.url);

  return (
    <li>
      <a href={link.url} target="_blank" rel="noreferrer noopener" className={styles.link}>
        {link.kind === 'video' ? (
          <span className={styles.thumb} aria-hidden="true">
            <Play size={18} strokeWidth={1.5} />
          </span>
        ) : null}
        <span className={styles.linkText}>
          <span className={styles.linkKind}>
            {KIND_LABEL[link.kind]}
            {link.lengthNote ? ` · ${link.lengthNote}` : null}
          </span>
          <span className={styles.linkTitle}>
            {link.title}
            <ArrowUpRight size={14} strokeWidth={1.5} aria-hidden="true" />
          </span>
          <span className={styles.linkSource}>
            {link.sourceName}
            {host ? ` · opens ${host}` : null}
            <span className={styles.visuallyHidden}> (opens in a new tab)</span>
          </span>
        </span>
      </a>
    </li>
  );
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

/** The most recent check across the list, as a date. */
function latestChecked(links: GlossaryLink[]): string | null {
  const latest = links
    .map((link) => link.checkedAt)
    .filter(Boolean)
    .sort()
    .pop();
  return latest ? checkedDate(latest) : null;
}
