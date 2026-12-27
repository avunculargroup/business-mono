import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PackEditor } from './PackEditor';
import { recordPackExport } from '@/app/actions/usage';
import { allows, fill } from '@/lib/client-editions';
import { requireClientEdition } from '@/lib/client-editions/resolve';
import { requireClientRepositories, readContext } from '@/lib/repositories';
import { noteVisit } from '@/lib/usage';
import page from '@/components/Page.module.css';

export const metadata: Metadata = { title: 'Prepare' };

/**
 * One pack.
 *
 * The server resolves the template and the facts — both of which are BTS's —
 * and hands them to a client component, which owns everything the subscriber
 * writes. The boundary between the two halves of the page is the boundary
 * between the two layers of the model, and it is not a coincidence: facts
 * refresh, prose persists, and the prose has to live where the server cannot
 * see it for that to be structurally true rather than a policy.
 */
export default async function PackPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ pack?: string }>;
}) {
  const [{ slug }, { pack }] = await Promise.all([params, searchParams]);

  const [repositories, edition] = await Promise.all([
    requireClientRepositories(),
    requireClientEdition(),
  ]);
  noteVisit(repositories, 'prepare');
  const ctx = readContext();

  const template = await repositories.prepare.template(ctx, slug);
  if (!template) notFound();

  // The whole law and rulings list, only for a template with a precedent
  // section, which is where cited entries land. Read whole so the server never
  // learns which entries a pack cites; a failed read only drops the notice.
  const takesLaw =
    allows(edition, 'law') && template.sections.some((section) => section.acceptsCitations);
  const [resolved, identity, notice, law] = await Promise.all([
    repositories.prepare.resolveFacts(ctx, template.factsRequired),
    repositories.compliance.identity(ctx),
    repositories.compliance.activeDocument(ctx, 'information_notice'),
    takesLaw ? repositories.law.entries(ctx, edition.key).catch(() => null) : null,
  ]);

  return (
    <>
      <Link href="/prepare" className={page.lede}>
        ← Prepare
      </Link>

      <header className={page.header}>
        <h1 className={page.title}>{template.title}</h1>
        <p className={page.lede}>
          {fill(edition.copy.ledes.prepareTemplate, { count: template.sections.length })}
        </p>
      </header>

      <PackEditor
        template={template}
        facts={resolved.facts}
        absent={resolved.absent}
        factsFetchedAt={resolved.resolvedAt}
        identity={identity}
        informationNotice={
          notice?.body
          // The export must carry a notice even when the library has none
          // loaded yet. A pack circulated without one is the failure this
          // fallback exists to prevent.
          ?? 'This document contains factual information only. It is not financial advice, '
            + 'does not take account of the objectives, financial situation or needs of any '
            + 'person, and is not a recommendation to acquire, hold or dispose of anything.'
        }
        {...(pack ? { initialPackId: pack } : {})}
        lawCurrent={law}
        onExport={recordPackExport.bind(null, template.slug)}
      />
    </>
  );
}
