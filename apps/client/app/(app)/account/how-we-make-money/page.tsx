import type { Metadata } from 'next';
import Link from 'next/link';
import { requireClientEdition } from '@/lib/client-editions/resolve';
import { requireClientRepositories } from '@/lib/repositories';
import { noteVisit } from '@/lib/usage';
import page from '@/components/Page.module.css';

export const metadata: Metadata = { title: 'How we make money' };

/**
 * A route, not a footer. Linked from Account and from the shell's footer,
 * beside the information notice.
 *
 * Copy only, from the edition config: subscriptions, BTS's own workshops,
 * facilitation and coaching, and no referral fees or paid placement. It once
 * listed `commercial_relationships` rows for the Directory's entities; that
 * read went with the Directory, and the table is team-only. `no_fees_mvp`
 * still holds the no-fees rule in the database, so this page and the
 * constraint say the same thing.
 */
export default async function HowWeMakeMoneyPage() {
  const [repositories, edition] = await Promise.all([
    requireClientRepositories(),
    requireClientEdition(),
  ]);
  noteVisit(repositories, 'account');

  return (
    <>
      <Link href="/account" className={page.lede}>
        ← Account
      </Link>

      <header className={page.header}>
        <h1 className={page.title}>How we make money</h1>
        <p className={page.lede}>{edition.copy.ledes.howWeMakeMoney}</p>
      </header>

      {edition.copy.howWeMakeMoney.map((section) => (
        <section key={section.heading} className={page.section}>
          <h2 className={page.sectionTitle}>{section.heading}</h2>
          <p className={page.lede}>{section.body}</p>
        </section>
      ))}
    </>
  );
}
