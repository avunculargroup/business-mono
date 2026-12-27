'use client';

import { useEffect, useState } from 'react';
import type { LawItem } from '@platform/data';
import {
  lawCitationKey,
  listLawCitations,
  listPacks,
  removeLawCitation,
  saveLawCitation,
  type StoredLawCitation,
  type StoredPack,
} from '@/lib/prepare/store';
import styles from './CiteLaw.module.css';

/**
 * **Cite in a pack**, on a law and rulings entry: the join between `/law` and
 * `/prepare`.
 *
 * The entry lands in the pack's precedent section, the one that declares
 * `accepts_citations`, as the register's facts do. It travels with its
 * citation, summary, standing and the date that standing was checked, so the
 * pack can say later if the law has moved on.
 *
 * A client component because packs are in IndexedDB and the server has never
 * seen one.
 */
export function CiteLaw({ item, sourceUrl }: { item: LawItem; sourceUrl: string | null }) {
  const [packs, setPacks] = useState<StoredPack[] | null>(null);
  const [cited, setCited] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState(false);

  useEffect(() => {
    async function load() {
      // Only packs whose template has a precedent section. A pack with nowhere
      // to put the entry is not offered, rather than accepting one that would
      // then render nowhere.
      const accepting = (await listPacks()).filter(
        (pack) => pack.status === 'in_progress' && pack.acceptsCitations,
      );
      const existing = await Promise.all(accepting.map((pack) => listLawCitations(pack.id)));

      setPacks(accepting);
      setCited(
        new Set(
          existing
            .flat()
            .filter((citation) => citation.item.slug === item.slug)
            .map((citation) => citation.packId),
        ),
      );
    }

    // IndexedDB unavailable: the entry still reads, and only the cite action
    // is missing, which is the right thing to lose.
    load().catch(() => setPacks([]));
  }, [item.slug]);

  if (packs === null) return null;

  if (packs.length === 0) {
    return (
      <span
        className={styles.none}
        title="Open a pack with a precedent section, such as a board paper, to cite this into it"
      >
        No pack to cite into
      </span>
    );
  }

  async function toggle(pack: StoredPack) {
    const id = lawCitationKey(pack.id, item.slug);

    if (cited.has(pack.id)) {
      await removeLawCitation(id);
      setCited((current) => {
        const next = new Set(current);
        next.delete(pack.id);
        return next;
      });
      return;
    }

    const citation: StoredLawCitation = {
      id,
      packId: pack.id,
      item,
      sourceUrl,
      citedAt: new Date().toISOString(),
    };

    await saveLawCitation(citation);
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
        <span className={styles.menu} role="group" aria-label={`Cite ${item.title}`}>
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
