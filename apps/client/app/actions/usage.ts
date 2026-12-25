'use server';

import { getClientRepositories, readContext } from '@/lib/repositories';

/**
 * Count a /prepare pack export. The pack itself never comes here.
 *
 * The page binds this to the template slug before handing it to `PackEditor`,
 * so the browser calls it with no arguments at all: an export reports *that* a
 * pack went out, never what it said. The template and the facts are resolved
 * again here, from BTS's own data, because `prepare_generations` records what
 * BTS served — the facts current at export, which is the moment the document
 * left the subscriber's screen.
 *
 * Best-effort: a usage count must never surface as an error on an export the
 * subscriber has already downloaded.
 */
export async function recordPackExport(templateSlug: string): Promise<void> {
  try {
    const repositories = await getClientRepositories();
    if (!repositories) return;
    const ctx = readContext();

    const template = await repositories.prepare.template(ctx, templateSlug);
    if (!template) return;

    const { facts } = await repositories.prepare.resolveFacts(ctx, template.factsRequired);

    await repositories.writes.recordGeneration({
      templateId: template.id,
      templateVersion: template.version,
      artefactType: template.artefactType,
      factSnapshot: facts,
      event: 'exported',
    });
  } catch {
    // Deliberately silent; see above.
  }
}
