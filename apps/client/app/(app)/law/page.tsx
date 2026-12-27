import type { Metadata } from 'next';
import Link from 'next/link';
import { LAW_KINDS, type LawItem, type LawKind } from '@platform/data';
import { EmptyDay } from '@/components/EmptyDay';
import { requireClientEdition } from '@/lib/client-editions/resolve';
import { LawStanding } from '@/components/LawStanding';
import { KIND_LABEL, datedLine, isLawKind } from '@/lib/law';
import { requireClientRepositories, readContext } from '@/lib/repositories';
import { noteVisit } from '@/lib/usage';
import page from '@/components/Page.module.css';
import styles from './law.module.css';

export const metadata: Metadata = { title: 'Law and rulings' };

/**
 * Every published entry the edition sees: legislation, then rulings, then
 * cases, each newest first, with its standing beside it.
 *
 * A kind filter narrows the list through the URL, so a filtered view can be
 * linked to and needs no client code. A kind with no published entry is not
 * offered as a filter, the rule the Library's index follows for sections.
 */
export default async function LawPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string }>;
}) {
  const [{ kind }, repositories, edition] = await Promise.all([
    searchParams,
    requireClientRepositories(),
    requireClientEdition(),
  ]);
  noteVisit(repositories, 'law');

  const items = await repositories.law.entries(readContext(), edition.key);
  const kinds = LAW_KINDS.filter((one) => items.some((item) => item.kind === one));
  const selected: LawKind | null = isLawKind(kind) && kinds.includes(kind) ? kind : null;

  const groups = (selected ? [selected] : kinds).map((one) => ({
    kind: one,
    items: items.filter((item) => item.kind === one),
  }));

  return (
    <>
      <header className={page.header}>
        <h1 className={page.title}>Law and rulings</h1>
        <p className={page.lede}>{edition.copy.ledes.law}</p>
      </header>

      {items.length === 0 ? (
        <EmptyDay
          headline={edition.copy.emptyStates.lawNone.headline}
          detail={edition.copy.emptyStates.lawNone.detail}
        />
      ) : (
        <>
          {kinds.length > 1 ? (
            <nav aria-label="Show">
              <ul className={styles.kinds}>
                <li>
                  <Link
                    href="/law"
                    className={`${styles.kind} ${selected === null ? styles.kindCurrent : ''}`}
                    aria-current={selected === null ? 'page' : undefined}
                  >
                    All
                  </Link>
                </li>
                {kinds.map((one) => (
                  <li key={one}>
                    <Link
                      href={`/law?kind=${one}`}
                      className={`${styles.kind} ${selected === one ? styles.kindCurrent : ''}`}
                      aria-current={selected === one ? 'page' : undefined}
                    >
                      {KIND_LABEL[one]}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}

          <div className={styles.groups}>
            {groups.map((group) => (
              <section key={group.kind} aria-labelledby={`law-${group.kind}`}>
                <h2 id={`law-${group.kind}`} className={styles.groupTitle}>
                  {KIND_LABEL[group.kind]}
                </h2>
                <ul className={styles.items}>
                  {group.items.map((item) => (
                    <ItemRow key={item.slug} item={item} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}

function ItemRow({ item }: { item: LawItem }) {
  return (
    <li>
      <Link href={`/law/${item.slug}`} className={styles.item}>
        <span className={styles.itemHead}>
          <span className={styles.itemTitle}>{item.title}</span>
          <LawStanding standing={item.standing} />
        </span>
        <span className={styles.citation}>{item.citation}</span>
        <span className={styles.itemMeta}>{datedLine(item)}</span>
        <span className={styles.summary}>{item.summary}</span>
      </Link>
    </li>
  );
}
