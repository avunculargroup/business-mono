'use client';

import type { Fact } from '@platform/data';
import { citationKey } from '@/lib/prepare/store';
import { CiteInPack } from '@/components/CiteInPack';

/**
 * **Cite in a pack** — the join between `/register` and `/prepare`.
 *
 * The two are the same feature at two stages: gathering evidence, and
 * assembling it. Before this existed they did not know about each other, and
 * the register read like a list of holdings to browse. With it, someone using
 * the register is visibly building a case — which is what makes the register's
 * purpose legible from the interface rather than from a disclaimer.
 *
 * The fact travels whole: same `Fact` shape, same provenance, so a cited fact
 * renders in the pack exactly as a bound one does and carries its source into
 * the appendix.
 */
export function CiteInAPack({
  fact,
  entitySlug,
  entityName,
}: {
  fact: Fact;
  entitySlug: string;
  entityName: string;
}) {
  return (
    <CiteInPack
      kind="fact"
      itemKey={fact.key}
      label={fact.label}
      noneTitle="Open a pack with a precedent section — a board paper — to cite facts into it"
      size="compact"
      matches={(citation) => citation.fact.key === fact.key}
      build={(pack) => ({
        id: citationKey(pack.id, fact.key),
        packId: pack.id,
        entitySlug,
        entityName,
        fact,
        citedAt: new Date().toISOString(),
      })}
    />
  );
}
