'use client';

import type { Finding } from '@platform/data';
import { findingCitationKey } from '@/lib/prepare/store';
import { CiteInPack } from '../CiteInPack';

/**
 * **Cite in a pack**, on a finding: the join between the Brief and `/prepare`.
 *
 * The register's cite action carries implementation facts into a precedent
 * section. This one carries a market observation into the section that
 * declares `accepts_findings`, with its figures and source, so a finding read
 * in the Brief can become evidence in a board paper.
 *
 * Spec: `docs/features/client-app/cite-finding-spec.md`.
 */
export function CiteFinding({
  finding,
  briefId,
  briefDate,
}: {
  finding: Finding;
  briefId: string;
  /** `YYYY-MM-DD`, the edition's own date. */
  briefDate: string;
}) {
  return (
    <CiteInPack
      kind="finding"
      itemKey={`${briefId}:${finding.id}`}
      label={finding.headline}
      noneTitle="Open a pack with a market-context section, such as a board paper, to cite findings into it"
      prefer="start"
      matches={(citation) => citation.briefId === briefId && citation.finding.id === finding.id}
      build={(pack) => ({
        id: findingCitationKey(pack.id, briefId, finding.id),
        packId: pack.id,
        briefId,
        briefDate,
        finding,
        citedAt: new Date().toISOString(),
      })}
    />
  );
}
