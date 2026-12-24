import { ArrowUpRight, Building2, Globe, Landmark, LineChart, type LucideIcon } from 'lucide-react';
import { HEADLINE_CATEGORIES, type BriefHeadline, type BriefHeadlines, type HeadlineCategory } from '@platform/data';
import { Freshness } from '@/components/Freshness';
import { shortDate, windowEnd } from '@/lib/edition';
import { Stated } from './Edition';
import styles from './InTheNews.module.css';

const CATEGORY: Record<HeadlineCategory, { label: string; icon: LucideIcon }> = {
  regulatory: { label: 'Regulatory', icon: Landmark },
  corporate: { label: 'Corporate', icon: Building2 },
  macro: { label: 'Macro', icon: LineChart },
  international: { label: 'International', icon: Globe },
};

/**
 * What other publishers reported, grouped by category.
 *
 * Rows, never cards: findings are cards, and the difference in shape tells a
 * reader which kind of claim they are looking at. Order comes from the
 * repository (category, then newest first), never from the editor, and no row
 * carries a number. The only gold is the freshness dot; categories carry a
 * grey icon and no colour.
 *
 * Every state says something. A day with no headlines, or none published yet,
 * gets a line, because a section that vanishes reads as one that was never
 * there.
 */
export function InTheNews({
  headlines,
  quietLine,
  notYetLine,
}: {
  headlines: BriefHeadlines;
  /** Contains `{time}`, the end of the window the quiet day covered. */
  quietLine: string;
  notYetLine: string;
}) {
  if (headlines.state === 'not_yet') {
    return <Stated>{notYetLine}</Stated>;
  }

  if (headlines.state === 'empty') {
    return (
      <>
        <Freshness asAt={headlines.asAt} expectedCadenceDays={1} allowanceDays={0} />
        <Stated>{quietLine.replace('{time}', windowEnd(headlines.asAt) ?? 'today')}</Stated>
      </>
    );
  }

  const groups = HEADLINE_CATEGORIES.map((category) => ({
    category,
    rows: headlines.headlines.filter((h) => h.category === category),
  })).filter((group) => group.rows.length > 0);

  return (
    <div className={styles.news}>
      <div className={styles.asAt}>
        <Freshness asAt={headlines.asAt} expectedCadenceDays={1} allowanceDays={0} />
      </div>
      {groups.map(({ category, rows }) => {
        const { label, icon: Icon } = CATEGORY[category];
        return (
          <section key={category} className={styles.group} aria-labelledby={`news-${category}`}>
            <h3 id={`news-${category}`} className={styles.category}>
              <span className={styles.icon} aria-hidden="true">
                <Icon size={14} strokeWidth={1.5} />
              </span>
              {label}
            </h3>
            <ul className={styles.rows}>
              {rows.map((headline) => (
                <Row key={headline.id} headline={headline} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function Row({ headline }: { headline: BriefHeadline }) {
  const date = headline.publishedAt ? shortDate(headline.publishedAt) : null;
  return (
    <li>
      <a
        href={headline.sourceUrl}
        target="_blank"
        rel="noreferrer noopener"
        className={styles.row}
        aria-label={`${headline.title}, ${headline.sourceName}${headline.paywalled ? ', behind a paywall' : ''}. Opens ${headline.sourceName} in a new tab`}
      >
        <span className={styles.title}>
          {headline.title}
          <ArrowUpRight className={styles.out} size={14} strokeWidth={1.5} aria-hidden="true" />
        </span>
        <span className={styles.byline}>
          <span>{headline.sourceName}</span>
          {headline.paywalled ? <span className={styles.paywall}>Paywall</span> : null}
          {date ? <span className={styles.date}>{date}</span> : null}
        </span>
      </a>
    </li>
  );
}
