import { ArrowUpRight, BookOpen } from 'lucide-react';
import { ArticleMarkdown } from '@platform/ui/ArticleMarkdown';
import styles from './compliance.module.css';

export interface GlossaryPreviewLink {
  id: string;
  kind: string;
  title: string;
  url: string;
  sourceName: string;
  lengthNote: string | null;
  status: string;
}

export interface GlossaryPreviewEntry {
  term: string;
  category: string;
  summary: string;
  body: string;
  aliases: string[];
  metricKeys: string[];
  links: GlossaryPreviewLink[];
  related: Array<{ slug: string; term: string | null; status: string | null }>;
}

/** The same names Minute's glossary uses for its groups. */
const CATEGORY_LABEL: Record<string, string> = {
  indicators: 'Indicators',
  bitcoin: 'Bitcoin',
  macro: 'Economy',
  treasury: 'Treasury',
};

const KIND_LABEL: Record<string, string> = {
  article: 'Article',
  video: 'Video',
  paper: 'Paper',
};

/**
 * A glossary entry laid out the way a subscriber will read it in Minute, so a
 * reviewer reads the whole thing before recording a review: the summary, the
 * body as rendered prose, where the term links from, every explainer and the
 * related terms.
 *
 * It differs from Minute's page in one way, on purpose. Minute shows only
 * approved explainers and published related terms; this shows all of them and
 * says which ones a subscriber will see, so nothing is approved by accident.
 */
export function GlossaryPreview({ entry }: { entry: GlossaryPreviewEntry }) {
  const links = entry.links.filter((link) => link.status !== 'withdrawn');

  return (
    <article className={styles.glossaryPreview} aria-label={`${entry.term}, as it reads in Minute`}>
      <p className={styles.previewCrumb}>Glossary / {CATEGORY_LABEL[entry.category] ?? entry.category}</p>
      <h4 className={styles.previewTerm}>{entry.term}</h4>
      {entry.summary ? <p className={styles.previewSummary}>{entry.summary}</p> : null}

      {entry.body ? (
        <div className={styles.previewBody}>
          <ArticleMarkdown>{entry.body}</ArticleMarkdown>
        </div>
      ) : (
        <p className={styles.empty}>No body yet.</p>
      )}

      <section className={styles.previewPart}>
        <h5 className={styles.previewPartTitle}>Where it appears in Minute</h5>
        {entry.metricKeys.length === 0 && entry.aliases.length === 0 ? (
          <p className={styles.previewText}>Nowhere yet: it has no metric keys and no words to match.</p>
        ) : (
          <ul className={styles.previewList}>
            {entry.metricKeys.length > 0 ? (
              <li>
                Indicators, and any Brief finding on{' '}
                {entry.metricKeys.map((key, index) => (
                  <span key={key}>
                    {index > 0 ? ', ' : null}
                    <code className={styles.slug}>{key}</code>
                  </span>
                ))}
              </li>
            ) : null}
            {entry.aliases.length > 0 ? (
              <li>Headlines and the Report when they use: {entry.aliases.join(', ')}</li>
            ) : null}
          </ul>
        )}
      </section>

      <section className={styles.previewPart}>
        <h5 className={styles.previewPartTitle}>Explainers</h5>
        {links.length === 0 ? (
          <p className={styles.previewText}>None yet. The entry can still be published without one.</p>
        ) : (
          <ul className={styles.previewLinks}>
            {links.map((link) => (
              <li key={link.id} className={styles.previewLink}>
                <a href={link.url} target="_blank" rel="noreferrer noopener">
                  {link.title} <ArrowUpRight size={12} strokeWidth={1.5} aria-hidden="true" />
                </a>
                <span className={styles.hint}>
                  {KIND_LABEL[link.kind] ?? link.kind} · {link.sourceName}
                  {link.lengthNote ? ` · ${link.lengthNote}` : ''}
                </span>
                <span className={link.status === 'approved' ? styles.liveBadge : styles.statusBadge}>
                  {link.status === 'approved' ? 'Shows in Minute' : 'Not approved yet'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {entry.related.length > 0 ? (
        <section className={styles.previewPart}>
          <h5 className={styles.previewPartTitle}>Related terms</h5>
          <ul className={styles.previewList}>
            {entry.related.map((one) => (
              <li key={one.slug}>
                {one.term ?? one.slug}
                {one.status === 'published'
                  ? null
                  : one.term
                    ? ' (shows once that entry is published)'
                    : ' (no entry with this slug yet)'}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}

export interface LibraryPreviewEntry {
  sectionTitle: string;
  title: string;
  body: string;
  references: string[];
}

/**
 * A library entry laid out the way a subscriber reads it in Minute: the section,
 * the title, the body as rendered prose and what it cites. Before this, a
 * library draft in the queue showed only its title and checks, and the text
 * could be read only by opening the editor.
 */
export function LibraryPreview({ entry }: { entry: LibraryPreviewEntry }) {
  return (
    <article className={styles.glossaryPreview} aria-label={`${entry.title}, as it reads in Minute`}>
      <p className={styles.previewCrumb}>Library / {entry.sectionTitle}</p>
      <h4 className={styles.previewTerm}>{entry.title}</h4>

      {entry.body ? (
        <div className={styles.previewBody}>
          <ArticleMarkdown>{entry.body}</ArticleMarkdown>
        </div>
      ) : (
        <p className={styles.empty}>No body yet.</p>
      )}

      {entry.references.length > 0 ? (
        <section className={styles.previewPart}>
          <h5 className={styles.previewPartTitle}>References</h5>
          <ul className={styles.previewList}>
            {entry.references.map((reference) => (
              <li key={reference}>{reference}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}

/** Opens the whole entry, laid out as Minute shows it. */
export function ReadEntryButton({ reading, onToggle }: { reading: boolean; onToggle: () => void }) {
  return (
    <button type="button" className={styles.ghostButton} onClick={onToggle} aria-expanded={reading}>
      <BookOpen size={16} strokeWidth={1.5} />
      {reading ? 'Close entry' : 'Read entry'}
    </button>
  );
}

export interface ReportPreviewEntry {
  title: string;
  publisherName: string;
  kind: string;
  publishedOn: string | null;
  sourceUrl: string;
  summary: string;
  keyPoints: string[];
}

/**
 * A report's summary and key points the way Minute shows them, with the link
 * to the publisher's page, so the review is of what a subscriber will read
 * and the summary can be checked against the report itself.
 */
export function ReportPreview({ entry }: { entry: ReportPreviewEntry }) {
  return (
    <article className={styles.glossaryPreview} aria-label={`${entry.title}, as it reads in Minute`}>
      <p className={styles.previewCrumb}>
        Reports / {entry.publisherName} · {entry.kind}
        {entry.publishedOn ? ` · ${entry.publishedOn}` : ''}
      </p>
      <h4 className={styles.previewTerm}>{entry.title}</h4>
      <p className={styles.previewSummary}>{entry.summary}</p>

      <section className={styles.previewPart}>
        <h5 className={styles.previewPartTitle}>Key points</h5>
        {entry.keyPoints.length === 0 ? (
          <p className={styles.previewText}>None. The page shows the summary alone.</p>
        ) : (
          <ul className={styles.previewList}>
            {entry.keyPoints.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.previewPart}>
        <h5 className={styles.previewPartTitle}>The report</h5>
        <p className={styles.previewText}>
          <a href={entry.sourceUrl} target="_blank" rel="noreferrer noopener">
            Open it on the publisher&apos;s site <ArrowUpRight size={12} strokeWidth={1.5} aria-hidden="true" />
          </a>
        </p>
      </section>
    </article>
  );
}
