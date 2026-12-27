import type { Fact, Finding, LawItem } from '@platform/data';

/**
 * The local store. Everything the subscriber writes lives here and nowhere
 * else.
 *
 * This module is the not-advice boundary expressed as a fact about where bytes
 * live. There is no server mirror, no sync, no best-effort backup, and
 * no fetch anywhere in this file — a reviewer can establish that by reading it,
 * which is the point. `prose.test.ts` asserts it over the built source.
 *
 * The cost is real: cleared browser data destroys a pack. That is handled
 * honestly rather than quietly, by `exportWorkingCopy` and a first-run message
 * that says packs live on this device. Once, clearly, with no nagging.
 */

const DB_NAME = 'bts-prepare';
const DB_VERSION = 4;

const PACKS = 'packs';
const RESPONSES = 'responses';
const SNAPSHOTS = 'snapshots';
const CITATIONS = 'citations';
const FINDING_CITATIONS = 'finding_citations';
const LAW_CITATIONS = 'law_citations';

export interface StoredPack {
  id: string;
  templateSlug: string;
  templateVersion: string;
  artefactType: string;
  /** Subscriber-editable. Defaults to the template title. */
  title: string;
  status: 'in_progress' | 'complete';
  /**
   * Whether this pack's template has a precedent section.
   *
   * Copied from the template at creation so `/register` can answer "which of my
   * packs can take this citation" without loading templates it has no other
   * reason to fetch. A pack whose template has no precedent section is not
   * offered, rather than accepting a citation that would then render nowhere.
   *
   * Optional because packs created before Cite in a pack existed do not carry
   * it; absent reads as false.
   */
  acceptsCitations?: boolean;
  /**
   * Whether this pack's template has a section that takes findings cited from
   * the Brief. Copied at creation, as `acceptsCitations` is, and absent on
   * older packs until they are next opened.
   */
  acceptsFindings?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StoredResponse {
  /** `${packId}:${sectionId}` — IndexedDB keys are single values. */
  id: string;
  packId: string;
  sectionId: string;
  /** The subscriber's prose. Never transmitted. */
  body: string;
  skipped: boolean;
  updatedAt: string;
}

export interface StoredFactSnapshot {
  packId: string;
  fetchedAt: string;
  facts: Fact[];
}

/** A pack and everything belonging to it, for export and import. */
export interface WorkingCopy {
  /**
   * 4 on export, 1 to 4 on import.
   *
   * Version 1 predates Cite in a pack and carries no `citations`; version 2
   * predates findings and carries no `findingCitations`; version 3 predates
   * law and rulings and carries no `lawCitations`. All still import, because
   * a hand-off that stops working after an upgrade is a hand-off nobody
   * trusts — a missing field reads as an empty list.
   */
  formatVersion: 1 | 2 | 3 | 4;
  pack: StoredPack;
  responses: StoredResponse[];
  snapshot: StoredFactSnapshot | null;
  /** Added at format version 2. A hand-off without them loses the precedents. */
  citations?: StoredCitation[];
  /** Added at format version 3. */
  findingCitations?: StoredFindingCitation[];
  /** Added at format version 4. */
  lawCitations?: StoredLawCitation[];
  exportedAt: string;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PACKS)) {
        db.createObjectStore(PACKS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(RESPONSES)) {
        const store = db.createObjectStore(RESPONSES, { keyPath: 'id' });
        store.createIndex('packId', 'packId', { unique: false });
      }
      if (!db.objectStoreNames.contains(SNAPSHOTS)) {
        db.createObjectStore(SNAPSHOTS, { keyPath: 'packId' });
      }
      // Added at version 2, for Cite in a pack. The guard means an existing
      // device upgrades without losing the packs already on it.
      if (!db.objectStoreNames.contains(CITATIONS)) {
        const store = db.createObjectStore(CITATIONS, { keyPath: 'id' });
        store.createIndex('packId', 'packId', { unique: false });
      }
      // Added at version 3, for findings cited from the Brief.
      if (!db.objectStoreNames.contains(FINDING_CITATIONS)) {
        const store = db.createObjectStore(FINDING_CITATIONS, { keyPath: 'id' });
        store.createIndex('packId', 'packId', { unique: false });
      }
      // Added at version 4, for law and rulings.
      if (!db.objectStoreNames.contains(LAW_CITATIONS)) {
        const store = db.createObjectStore(LAW_CITATIONS, { keyPath: 'id' });
        store.createIndex('packId', 'packId', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function run<T>(
  storeName: string,
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDatabase().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(storeName, mode);
        const request = work(transaction.objectStore(storeName));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        transaction.oncomplete = () => db.close();
      }),
  );
}

export function responseKey(packId: string, sectionId: string): string {
  return `${packId}:${sectionId}`;
}

export async function listPacks(): Promise<StoredPack[]> {
  const packs = await run<StoredPack[]>(PACKS, 'readonly', (store) => store.getAll());
  return packs.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

export function getPack(id: string): Promise<StoredPack | undefined> {
  return run<StoredPack | undefined>(PACKS, 'readonly', (store) => store.get(id));
}

export async function savePack(pack: StoredPack): Promise<void> {
  await run(PACKS, 'readwrite', (store) => store.put(pack));
}

export async function deletePack(id: string): Promise<void> {
  const [responses, findingCitations, lawCitations] = await Promise.all([
    listResponses(id),
    listFindingCitations(id),
    listLawCitations(id),
  ]);
  await Promise.all([
    run(PACKS, 'readwrite', (store) => store.delete(id)),
    run(SNAPSHOTS, 'readwrite', (store) => store.delete(id)),
    ...responses.map((response) =>
      run(RESPONSES, 'readwrite', (store) => store.delete(response.id)),
    ),
    ...findingCitations.map((citation) => removeFindingCitation(citation.id)),
    ...lawCitations.map((citation) => removeLawCitation(citation.id)),
  ]);
}

export function listResponses(packId: string): Promise<StoredResponse[]> {
  return run<StoredResponse[]>(RESPONSES, 'readonly', (store) =>
    store.index('packId').getAll(packId),
  );
}

export async function saveResponse(response: StoredResponse): Promise<void> {
  await run(RESPONSES, 'readwrite', (store) => store.put(response));
}

export function getSnapshot(packId: string): Promise<StoredFactSnapshot | undefined> {
  return run<StoredFactSnapshot | undefined>(SNAPSHOTS, 'readonly', (store) =>
    store.get(packId),
  );
}

export async function saveSnapshot(snapshot: StoredFactSnapshot): Promise<void> {
  await run(SNAPSHOTS, 'readwrite', (store) => store.put(snapshot));
}

/**
 * The backup mechanism, and the subscriber's to operate.
 *
 * Local-only storage has a real cost and this is the honest answer to it rather
 * than a quiet one: a JSON file the subscriber holds, which also happens to be
 * the hand-off when two trustees need to contribute to one minute. That is a
 * workaround, it is the first thing anyone will complain about, and it is
 * better than the alternative of putting their prose on a server.
 */
export async function exportWorkingCopy(packId: string): Promise<WorkingCopy> {
  const [pack, responses, snapshot, citations, findingCitations, lawCitations] = await Promise.all([
    getPack(packId),
    listResponses(packId),
    getSnapshot(packId),
    listCitations(packId),
    listFindingCitations(packId),
    listLawCitations(packId),
  ]);

  if (!pack) throw new Error(`No pack ${packId} on this device`);

  return {
    formatVersion: 4,
    pack,
    responses,
    snapshot: snapshot ?? null,
    citations,
    findingCitations,
    lawCitations,
    exportedAt: new Date().toISOString(),
  };
}

/**
 * Restore a working copy.
 *
 * Given a new id, always. Importing over the top of an existing pack is how
 * someone loses an afternoon's writing to a file they thought was newer, and
 * two packs side by side is a problem the subscriber can see and solve.
 */
export async function importWorkingCopy(copy: WorkingCopy, newId: string): Promise<string> {
  if (![1, 2, 3, 4].includes(copy.formatVersion)) {
    throw new Error('This working copy was written by a different version of Minute');
  }

  const now = new Date().toISOString();

  await savePack({ ...copy.pack, id: newId, updatedAt: now });

  await Promise.all(
    copy.responses.map((response) =>
      saveResponse({
        ...response,
        id: responseKey(newId, response.sectionId),
        packId: newId,
      }),
    ),
  );

  await Promise.all(
    (copy.citations ?? []).map((citation) =>
      saveCitation({
        ...citation,
        id: citationKey(newId, citation.fact.key),
        packId: newId,
      }),
    ),
  );

  await Promise.all(
    (copy.findingCitations ?? []).map((citation) =>
      saveFindingCitation({
        ...citation,
        id: findingCitationKey(newId, citation.briefId, citation.finding.id),
        packId: newId,
      }),
    ),
  );

  await Promise.all(
    (copy.lawCitations ?? []).map((citation) =>
      saveLawCitation({
        ...citation,
        id: lawCitationKey(newId, citation.item.slug),
        packId: newId,
      }),
    ),
  );

  if (copy.snapshot) await saveSnapshot({ ...copy.snapshot, packId: newId });

  return newId;
}

// ============================================================
// Citations — Cite in a pack
// ============================================================

/**
 * A fact carried over from `/register` into a pack.
 *
 * The register and `/prepare` are the same feature at two stages: gathering
 * evidence, and assembling it. Before this store existed they did not know
 * about each other, and the register read like a list of holdings to browse.
 * With it, someone using the register is visibly building a case — which is
 * what makes its purpose legible from the interface rather than from a
 * disclaimer.
 *
 * Citations live here rather than on the server for the same reason responses
 * do: which precedents a subscriber chose to gather is a fact about the
 * argument they are constructing, and that is theirs.
 */
export interface StoredCitation {
  /** `${packId}:${factKey}` — one citation per fact per pack. */
  id: string;
  packId: string;
  /**
   * Deliberately no section id.
   *
   * A citation is made from `/register`, which has never seen the pack's
   * template and so cannot know its sections. Recording a section here would
   * mean guessing one — and freezing a decision the template is allowed to
   * change when it is next versioned. The precedent section is resolved when
   * the pack renders, from whichever section declared `accepts_citations`.
   */
  /** The register entry it came from, so the pack can say where. */
  entitySlug: string;
  entityName: string;
  /** Same `Fact` shape as a bound fact, provenance and all. */
  fact: Fact;
  citedAt: string;
}

export function citationKey(packId: string, factKey: string): string {
  return `${packId}:${factKey}`;
}

export function listCitations(packId: string): Promise<StoredCitation[]> {
  return run<StoredCitation[]>(CITATIONS, 'readonly', (store) =>
    store.index('packId').getAll(packId),
  );
}

export async function saveCitation(citation: StoredCitation): Promise<void> {
  await run(CITATIONS, 'readwrite', (store) => store.put(citation));
}

export async function removeCitation(id: string): Promise<void> {
  await run(CITATIONS, 'readwrite', (store) => store.delete(id));
}

// ============================================================
// Finding citations — Cite a finding into a pack
// ============================================================

/**
 * A finding carried over from the Brief into a pack.
 *
 * Kept apart from register citations because it is a different kind of
 * evidence: a market observation, not how another entity implemented
 * something. It lands in the section that declares `accepts_findings`,
 * resolved when the pack renders, for the same reason a register citation
 * records no section. Spec: `docs/features/client-app/cite-finding-spec.md`.
 */
export interface StoredFindingCitation {
  /** `${packId}:${briefId}:${findingId}` — one citation per finding per pack. */
  id: string;
  packId: string;
  briefId: string;
  /** `YYYY-MM-DD`, the edition the finding was published in. */
  briefDate: string;
  /** Whole, as served: evidence and provenance travel with it. */
  finding: Finding;
  citedAt: string;
}

export function findingCitationKey(packId: string, briefId: string, findingId: string): string {
  return `${packId}:${briefId}:${findingId}`;
}

export function listFindingCitations(packId: string): Promise<StoredFindingCitation[]> {
  return run<StoredFindingCitation[]>(FINDING_CITATIONS, 'readonly', (store) =>
    store.index('packId').getAll(packId),
  );
}

export async function saveFindingCitation(citation: StoredFindingCitation): Promise<void> {
  await run(FINDING_CITATIONS, 'readwrite', (store) => store.put(citation));
}

export async function removeFindingCitation(id: string): Promise<void> {
  await run(FINDING_CITATIONS, 'readwrite', (store) => store.delete(id));
}

// ============================================================
// Law citations — Cite a law and rulings entry into a pack
// ============================================================

/**
 * A law and rulings entry carried into a pack: a section, a ruling or a case.
 *
 * It lands in the section that declares `accepts_citations`, the precedent
 * section, beside facts cited from the register, and records no section for
 * the reason a register citation records none. The entry travels as it stood
 * when cited, standing included, so a pack can say when the law has moved on
 * since: the pack compares it with the current list, read whole, on the
 * device.
 */
export interface StoredLawCitation {
  /** `${packId}:${slug}` — one citation per entry per pack. */
  id: string;
  packId: string;
  /** As served when cited. */
  item: LawItem;
  /** The primary source's address, so the export can carry it. */
  sourceUrl: string | null;
  citedAt: string;
}

export function lawCitationKey(packId: string, slug: string): string {
  return `${packId}:${slug}`;
}

export function listLawCitations(packId: string): Promise<StoredLawCitation[]> {
  return run<StoredLawCitation[]>(LAW_CITATIONS, 'readonly', (store) =>
    store.index('packId').getAll(packId),
  );
}

export async function saveLawCitation(citation: StoredLawCitation): Promise<void> {
  await run(LAW_CITATIONS, 'readwrite', (store) => store.put(citation));
}

export async function removeLawCitation(id: string): Promise<void> {
  await run(LAW_CITATIONS, 'readwrite', (store) => store.delete(id));
}
