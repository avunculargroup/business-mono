import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as store from './store';
import { savePack, saveFindingCitation, type StoredPack } from './store';
import { loadCiteState } from './cite';

vi.mock('./store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./store')>();
  return {
    ...actual,
    listPacks: vi.fn(actual.listPacks),
    listFindingCitations: vi.fn(actual.listFindingCitations),
  };
});

function pack(overrides: Partial<StoredPack>): StoredPack {
  return {
    id: 'pack-1',
    templateSlug: 'board-paper-treasury',
    templateVersion: '1.1',
    artefactType: 'board_paper',
    title: 'Board paper',
    status: 'in_progress',
    acceptsFindings: true,
    acceptsCitations: true,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

beforeEach(() => {
  indexedDB = new IDBFactory();
  vi.mocked(store.listPacks).mockClear();
  vi.mocked(store.listFindingCitations).mockClear();
});

describe('loadCiteState', () => {
  it('shares one read between buttons that mount together', async () => {
    await savePack(pack({ id: 'a' }));
    await savePack(pack({ id: 'b' }));
    await savePack(pack({ id: 'c' }));

    // Six findings in a Brief, each with its own button.
    await Promise.all(Array.from({ length: 6 }, () => loadCiteState('finding')));

    expect(store.listPacks).toHaveBeenCalledTimes(1);
    expect(store.listFindingCitations).toHaveBeenCalledTimes(3);
  });

  it('reads again once the shared read has settled', async () => {
    await loadCiteState('finding');
    await savePack(pack({ id: 'later' }));

    const { packs } = await loadCiteState('finding');

    expect(packs.map((p) => p.id)).toEqual(['later']);
    expect(store.listPacks).toHaveBeenCalledTimes(2);
  });

  it('offers only in-progress packs that take the kind', async () => {
    await savePack(pack({ id: 'minute', acceptsFindings: false, acceptsCitations: false }));
    await savePack(pack({ id: 'done', status: 'complete' }));
    await savePack(pack({ id: 'paper' }));
    await saveFindingCitation({
      id: 'paper:brief-1:f1',
      packId: 'paper',
      briefId: 'brief-1',
      briefDate: '2026-12-11',
      finding: { id: 'f1' } as never,
      citedAt: '2026-12-11T00:00:00Z',
    });

    const { packs, citations } = await loadCiteState('finding');

    expect(packs.map((p) => p.id)).toEqual(['paper']);
    expect(citations.map((c) => c.id)).toEqual(['paper:brief-1:f1']);
  });
});
