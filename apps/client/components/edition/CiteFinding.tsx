'use client';

import { useEffect, useState } from 'react';
import type { Finding } from '@platform/data';
import {
  findingCitationKey,
  listFindingCitations,
  listPacks,
  removeFindingCitation,
  saveFindingCitation,
  type StoredFindingCitation,
  type StoredPack,
} from '@/lib/prepare/store';
import styles from './CiteFinding.module.css';

/**
 * **Cite in a pack**, on a finding: the join between the Brief and `/prepare`.
 *
 * The register's cite action carries implementation facts into a precedent
 * section. This one carries a market observation into the section that
 * declares `accepts_findings`, with its figures and source, so a finding read
 * in the Brief can become evidence in a board paper.
 *
 * A client component because packs are in IndexedDB and the server has never
 * seen one. Spec: `docs/features/client-app/cite-finding-spec.md`.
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
  const [packs, setPacks] = useState<StoredPack[] | null>(null);
  const [cited, setCited] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState(false);

  useEffect(() => {
    async function load() {
      // Only packs whose template has a section that takes findings. A pack
      // with nowhere to put one is not offered, rather than accepting a
      // finding that would then render nowhere.
      const accepting = (await listPacks()).filter(
        (pack) => pack.status === 'in_progress' && pack.acceptsFindings,
      );
      const existing = await Promise.all(accepting.map((pack) => listFindingCitations(pack.id)));

      // Both at once, so the button never shows "Cite in a pack" for a
      // finding that is already cited.
      setPacks(accepting);
      setCited(
        new Set(
          existing
            .flat()
            .filter((citation) => citation.briefId === briefId && citation.finding.id === finding.id)
            .map((citation) => citation.packId),
        ),
      );
    }

    // IndexedDB unavailable: the Brief still reads, and only the cite action is
    // missing, which is the right thing to lose.
    load().catch(() => setPacks([]));
  }, [briefId, finding.id]);

  if (packs === null) return null;

  if (packs.length === 0) {
    return (
      <span
        className={styles.none}
        title="Open a pack with a market-context section, such as a board paper, to cite findings into it"
      >
        No pack to cite into
      </span>
    );
  }

  async function toggle(pack: StoredPack) {
    const id = findingCitationKey(pack.id, briefId, finding.id);

    if (cited.has(pack.id)) {
      await removeFindingCitation(id);
      setCited((current) => {
        const next = new Set(current);
        next.delete(pack.id);
        return next;
      });
      return;
    }

    const citation: StoredFindingCitation = {
      id,
      packId: pack.id,
      briefId,
      briefDate,
      finding,
      citedAt: new Date().toISOString(),
    };

    await saveFindingCitation(citation);
    setCited((current) => new Set(current).add(pack.id));
  }

  return (
    <span className={styles.cite}>
      <button
        type="button"
        className={styles.button}
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
      >
        {cited.size > 0 ? `Cited in ${cited.size}` : 'Cite in a pack'}
      </button>

      {open ? (
        <span className={styles.menu} role="group" aria-label={`Cite ${finding.headline}`}>
          {packs.map((pack) => (
            <button
              key={pack.id}
              type="button"
              className={styles.option}
              onClick={() => void toggle(pack)}
              aria-pressed={cited.has(pack.id)}
            >
              <span aria-hidden="true">{cited.has(pack.id) ? '✓ ' : ''}</span>
              {pack.title}
            </button>
          ))}
        </span>
      ) : null}
    </span>
  );
}
