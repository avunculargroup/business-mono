import { ArrowUpRight, Building2, Globe, Landmark, LineChart, type LucideIcon } from 'lucide-react';
import {
  HEADLINE_CATEGORIES,
  type BriefHeadline,
  type BriefHeadlines,
  type BriefQuote,
  type HeadlineCategory,
} from '@platform/data';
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
 * carries a number. The only gold inside is the fresh age; categories carry a
 * grey icon and no colour.
 *
 * Every state says something. A day with no headlines, or none published yet,
 * gets a line, because a section that vanishes reads as one that was never
 * there.
 *
 * The quote of the day, when there is one, leads the section in a shaded
 * panel, credited to its speaker and linked to the story it came from. A day
 * without one shows nothing in its place: no line, no empty panel.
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
      {headlines.quote ? <Quote quote={headlines.quote} headlines={headlines.headlines} /> : null}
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

/**
 * The words exactly as the story has them, in quote marks, with who said them
 * and where. No gold and no card edge: the shade alone sets it apart, so it
 * reads as part of the news, not as one of Minute's findings.
 */
function Quote({ quote, headlines }: { quote: BriefQuote; headlines: BriefHeadline[] }) {
  const story = headlines.find((h) => h.id === quote.headlineId);
  if (!story) return null;
  const date = story.publishedAt ? shortDate(story.publishedAt) : null;
  return (
    <figure className={styles.quote} aria-labelledby="news-quote">
      <p id="news-quote" className={styles.quoteLabel}>
        Quote of the day
      </p>
      <blockquote className={styles.quoteText} cite={story.sourceUrl}>
        <p>“{quote.text}”</p>
      </blockquote>
      <figcaption className={styles.credit}>
        <span className={styles.speaker}>
          {quote.speakerName}
          {quote.speakerRole ? `, ${quote.speakerRole}` : ''}
        </span>
        <a
          href={story.sourceUrl}
          target="_blank"
          rel="noreferrer noopener"
          className={styles.quoteSource}
          aria-label={`Quoted in ${story.sourceName}${story.paywalled ? ', behind a paywall' : ''}. Opens ${story.sourceName} in a new tab`}
        >
          Quoted in {story.sourceName}
          {date ? `, ${date}` : ''}
          <ArrowUpRight className={styles.out} size={14} strokeWidth={1.5} aria-hidden="true" />
        </a>
        <span className={styles.quoteStory}>From {story.title}</span>
      </figcaption>
    </figure>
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
