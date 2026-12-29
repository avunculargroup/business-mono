import Link from 'next/link';
import { Nav } from '@/components/Nav';
import { ReferenceNav } from '@/components/ReferenceNav';
import { TabBar } from '@/components/TabBar';
import { InformationNotice } from '@/components/InformationNotice';
import { StartAtTop } from '@/components/StartAtTop';
import { ClientEditionProvider } from '@/lib/client-editions/context';
import { requireClientEdition } from '@/lib/client-editions/resolve';
import styles from './shell.module.css';

/**
 * The authenticated shell.
 *
 * The information-only notice lives here and nowhere else. Rule 3: a notice
 * added per route is a notice eventually forgotten on a route, so adding a
 * ninth route cannot omit it — there is nothing to remember to add.
 *
 * Everything inside this group is already past both gates. `middleware.ts`
 * redirects an unauthenticated or un-acknowledged session before it reaches
 * here, and every repository read rejects one independently, so this layout
 * does no checking of its own.
 *
 * Three places: the top bar (`Nav`) on desktop, the tab bar (`TabBar`) on a
 * phone, and the Reference sections' own row (`ReferenceNav`) inside Reference.
 * All three read `lib/navigation.ts`. See
 * `docs/features/client-app/edition-navigation-spec.md`.
 *
 * The subscriber's edition is resolved here, once, and handed to the nav
 * through `ClientEditionProvider`; a session with none goes to `/no-access`.
 * See `docs/features/client-app/client-edition-config-spec.md`.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const edition = await requireClientEdition();

  return (
    <ClientEditionProvider edition={edition}>
      <div className={styles.shell}>
        <a href="#content" className={styles.skip}>
          Skip to content
        </a>
        <header className={styles.header}>
          <Nav />
          <ReferenceNav />
        </header>
        <main id="content" className={styles.content}>
          {children}
        </main>
        <footer className={styles.footer}>
          <InformationNotice />
          {/* Beside the notice, not inside it: the notice's text and its single
              placement here are fixed. */}
          <p className={styles.footerLinks}>
            <Link href="/account/help">Help and feedback</Link>
            {' · '}
            <Link href="/account/how-we-make-money">How we make money</Link>
          </p>
        </footer>
        <TabBar />
        <StartAtTop />
      </div>
    </ClientEditionProvider>
  );
}
