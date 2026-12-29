'use client';

import type { LawItem } from '@platform/data';
import { lawCitationKey } from '@/lib/prepare/store';
import { CiteInPack } from './CiteInPack';

/**
 * **Cite in a pack**, on a law and rulings entry: the join between `/law` and
 * `/prepare`.
 *
 * The entry lands in the pack's precedent section, the one that declares
 * `accepts_citations`, as the register's facts do. It travels with its
 * citation, summary, standing and the date that standing was checked, so the
 * pack can say later if the law has moved on.
 */
export function CiteLaw({ item, sourceUrl }: { item: LawItem; sourceUrl: string | null }) {
  return (
    <CiteInPack
      kind="law"
      itemKey={item.slug}
      label={item.title}
      noneTitle="Open a pack with a precedent section, such as a board paper, to cite this into it"
      prefer="start"
      matches={(citation) => citation.item.slug === item.slug}
      build={(pack) => ({
        id: lawCitationKey(pack.id, item.slug),
        packId: pack.id,
        item,
        sourceUrl,
        citedAt: new Date().toISOString(),
      })}
    />
  );
}
