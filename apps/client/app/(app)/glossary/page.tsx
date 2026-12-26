import type { Metadata } from 'next';
import Link from 'next/link';
import { GLOSSARY_CATEGORIES, type GlossaryTerm } from '@platform/data';
import { EmptyDay } from '@/components/EmptyDay';
import { requireClientEdition } from '@/lib/client-editions/resolve';
import { CATEGORY_LABEL } from '@/lib/glossary';
import { requireClientRepositories, readContext } from '@/lib/repositories';
import { noteVisit } from '@/lib/usage';
import page from '@/components/Page.module.css';
import styles from './glossary.module.css';

export const metadata: Metadata = { title: 'Glossary' };

/**
 * Every published term, grouped, each with its one-line summary.
 *
 * The Brief's chips lead into single entries; this page is for a reader who
 * comes looking. Groups with no published term are not rendered, the same
 * rule the Library's index follows. Both editions read the same glossary.
 */
export default async function GlossaryPage() {
  const [repositories, edition] = await Promise.all([
    requireClientRepositories(),
    requireClientEdition(),
  ]);
  noteVisit(repositories, 'glossary');
  const terms = await repositories.glossary.terms(readContext());

  const groups = GLOSSARY_CATEGORIES.map((category) => ({
    category,
    terms: terms.filter((term) => term.category === category),
  })).filter((group) => group.terms.length > 0);

  return (
    <>
      <header className={page.header}>
        <h1 className={page.title}>Glossary</h1>
        <p className={page.lede}>{edition.copy.ledes.glossary}</p>
      </header>

      {groups.length === 0 ? (
        <EmptyDay
          headline={edition.copy.emptyStates.glossaryNone.headline}
          detail={edition.copy.emptyStates.glossaryNone.detail}
        />
      ) : (
        <div className={styles.groups}>
          {groups.map((group) => (
            <section
              key={group.category}
              className={styles.group}
              aria-labelledby={`glossary-${group.category}`}
            >
              <h2 id={`glossary-${group.category}`} className={styles.groupTitle}>
                {CATEGORY_LABEL[group.category]}
              </h2>
              <ul className={styles.terms}>
                {group.terms.map((term) => (
                  <TermRow key={term.slug} term={term} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

function TermRow({ term }: { term: GlossaryTerm }) {
  return (
    <li>
      <Link href={`/glossary/${term.slug}`} className={styles.term}>
        <span className={styles.termName}>{term.term}</span>
        <span className={styles.summary}>{term.summary}</span>
      </Link>
    </li>
  );
}
