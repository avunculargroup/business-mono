import type { Metadata } from 'next';
import Link from 'next/link';
import { requireClientEdition } from '@/lib/client-editions/resolve';
import page from '@/components/Page.module.css';

export const metadata: Metadata = { title: 'Not in this edition' };

/**
 * Where the middleware sends a route the subscriber's edition does not include.
 *
 * Inside the shell, so the nav still shows and the subscriber is somewhere
 * rather than nowhere. It names no other edition: a page that says what a
 * different subscription would show is a sales page, and this one is a
 * signpost. The path has no RouteKey, so every edition reaches it. Spec:
 * `docs/features/client-app/client-edition-config-spec.md`.
 */
export default async function NotInEditionPage() {
  const edition = await requireClientEdition();

  return (
    <header className={page.header}>
      <h1 className={page.title}>Not in this edition</h1>
      <p className={page.lede}>
        {edition.copy.ledes.notInEdition} <Link href="/">The Brief</Link> ·{' '}
        <Link href="/reference">Reference</Link>
      </p>
    </header>
  );
}
