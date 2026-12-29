import {
  listCitations,
  listFindingCitations,
  listLawCitations,
  listPacks,
  removeCitation,
  removeFindingCitation,
  removeLawCitation,
  saveCitation,
  saveFindingCitation,
  saveLawCitation,
  type StoredCitation,
  type StoredFindingCitation,
  type StoredLawCitation,
  type StoredPack,
} from './store';

/**
 * The three things a subscriber can cite into a pack, and where each lives in
 * the local store: a register fact, a Brief finding, a law and rulings entry.
 * `CiteInPack` takes one of these kinds, so the menu is written once.
 */
export interface CitationByKind {
  fact: StoredCitation;
  finding: StoredFindingCitation;
  law: StoredLawCitation;
}

export type CiteKind = keyof CitationByKind;

interface KindStore<C> {
  /**
   * Only packs that can hold this kind. A pack with nowhere to put the
   * citation is not offered, rather than accepting one that would then render
   * nowhere: facts and law go to the section declaring `accepts_citations`,
   * findings to the one declaring `accepts_findings`.
   */
  accepts: (pack: StoredPack) => boolean;
  list: (packId: string) => Promise<C[]>;
  save: (citation: C) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

export const CITE_KINDS: { [K in CiteKind]: KindStore<CitationByKind[K]> } = {
  fact: {
    accepts: (pack) => pack.status === 'in_progress' && pack.acceptsCitations === true,
    list: listCitations,
    save: saveCitation,
    remove: removeCitation,
  },
  finding: {
    accepts: (pack) => pack.status === 'in_progress' && pack.acceptsFindings === true,
    list: listFindingCitations,
    save: saveFindingCitation,
    remove: removeFindingCitation,
  },
  law: {
    accepts: (pack) => pack.status === 'in_progress' && pack.acceptsCitations === true,
    list: listLawCitations,
    save: saveLawCitation,
    remove: removeLawCitation,
  },
};

export interface CiteState<C> {
  packs: StoredPack[];
  citations: C[];
}

const inFlight = new Map<CiteKind, Promise<CiteState<unknown>>>();

/**
 * The packs that take this kind and every citation of this kind in them.
 *
 * A page with many cite buttons (six findings in a Brief, a dozen facts on a
 * register entry) mounts them together, and each used to open the store and
 * read every pack's citations on its own. Calls made while a read is under way
 * now share it, so the store is read once per kind per render. Nothing is kept
 * after it settles, so a pack made later is seen on the next mount.
 */
export function loadCiteState<K extends CiteKind>(kind: K): Promise<CiteState<CitationByKind[K]>> {
  const pending = inFlight.get(kind);
  if (pending) return pending as Promise<CiteState<CitationByKind[K]>>;

  const store = CITE_KINDS[kind] as KindStore<CitationByKind[K]>;
  const read = (async () => {
    const packs = (await listPacks()).filter(store.accepts);
    const citations = (await Promise.all(packs.map((pack) => store.list(pack.id)))).flat();
    return { packs, citations };
  })().finally(() => inFlight.delete(kind));

  inFlight.set(kind, read);
  return read;
}
