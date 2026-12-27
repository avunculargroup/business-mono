import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import type { Finding, LawItem } from '@platform/data';
import {
  deletePack,
  exportWorkingCopy,
  findingCitationKey,
  getPack,
  importWorkingCopy,
  lawCitationKey,
  listFindingCitations,
  listLawCitations,
  removeFindingCitation,
  removeLawCitation,
  saveFindingCitation,
  saveLawCitation,
  savePack,
  type StoredFindingCitation,
  type StoredLawCitation,
  type StoredPack,
  type WorkingCopy,
} from './store';

const pack: StoredPack = {
  id: 'pack-1',
  templateSlug: 'board-paper-treasury',
  templateVersion: '1.1',
  artefactType: 'board_paper',
  title: 'Board paper',
  status: 'in_progress',
  acceptsCitations: true,
  acceptsFindings: true,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

const finding: Finding = {
  id: 'finding-2',
  findingType: 'streak',
  headline: 'Volatility (30d) has held between 46.9 and 51.8 for 10 consecutive days',
  detail: 'The persistence is the story, not the level.',
  evidence: [{ label: 'Held for', value: '10 consecutive days' }],
  asAt: '2026-12-10',
  provenance: [
    { sourceName: 'Coin Metrics', asAt: '2026-12-10', basis: 'derived' },
  ],
};

function citation(packId: string): StoredFindingCitation {
  return {
    id: findingCitationKey(packId, 'brief-1', finding.id),
    packId,
    briefId: 'brief-1',
    briefDate: '2026-12-11',
    finding,
    citedAt: '2026-12-12T00:00:00Z',
  };
}

const ruling: LawItem = {
  slug: 'high-court-case',
  kind: 'case',
  title: 'Regulator v Sample Lender',
  citation: '[2026] HCA 1',
  authority: 'High Court of Australia',
  datedOn: '2026-06-17',
  summary: 'A yield product was a financial product.',
  standing: 'current',
  standingNote: null,
  standingCheckedAt: '2026-12-20T00:00:00Z',
  aliases: [],
};

function lawCitation(packId: string): StoredLawCitation {
  return {
    id: lawCitationKey(packId, ruling.slug),
    packId,
    item: ruling,
    sourceUrl: 'https://example.invalid/hca',
    citedAt: '2026-12-21T00:00:00Z',
  };
}

beforeEach(() => {
  // A fresh database per test, so nothing one test saves is seen by the next.
  indexedDB = new IDBFactory();
});

describe('finding citations', () => {
  it('saves, lists by pack and removes', async () => {
    await savePack(pack);
    await saveFindingCitation(citation('pack-1'));
    await saveFindingCitation(citation('pack-2'));

    expect((await listFindingCitations('pack-1')).map((c) => c.id)).toEqual([
      'pack-1:brief-1:finding-2',
    ]);

    await removeFindingCitation('pack-1:brief-1:finding-2');
    expect(await listFindingCitations('pack-1')).toEqual([]);
  });

  it('keeps one citation per finding per pack', async () => {
    await saveFindingCitation(citation('pack-1'));
    await saveFindingCitation({ ...citation('pack-1'), citedAt: '2026-12-13T00:00:00Z' });

    expect(await listFindingCitations('pack-1')).toHaveLength(1);
  });

  it('goes with its pack when the pack is deleted', async () => {
    await savePack(pack);
    await saveFindingCitation(citation('pack-1'));

    await deletePack('pack-1');

    expect(await listFindingCitations('pack-1')).toEqual([]);
  });
});

describe('law citations', () => {
  it('saves, lists by pack, removes, and goes with its pack', async () => {
    await savePack(pack);
    await saveLawCitation(lawCitation('pack-1'));
    await saveLawCitation({ ...lawCitation('pack-1'), citedAt: '2026-12-22T00:00:00Z' });
    await saveLawCitation(lawCitation('pack-2'));

    expect((await listLawCitations('pack-1')).map((c) => c.id)).toEqual(['pack-1:high-court-case']);

    await removeLawCitation('pack-2:high-court-case');
    expect(await listLawCitations('pack-2')).toEqual([]);

    await deletePack('pack-1');
    expect(await listLawCitations('pack-1')).toEqual([]);
  });
});

describe('the upgrade to database version 3', () => {
  it('keeps the packs already on a version 2 device', async () => {
    // A device as it stood before findings: four stores, one pack.
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('bts-prepare', 2);
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore('packs', { keyPath: 'id' });
        db.createObjectStore('responses', { keyPath: 'id' }).createIndex('packId', 'packId');
        db.createObjectStore('snapshots', { keyPath: 'packId' });
        db.createObjectStore('citations', { keyPath: 'id' }).createIndex('packId', 'packId');
      };
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('packs', 'readwrite');
        tx.objectStore('packs').put(pack);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
      };
      request.onerror = () => reject(request.error);
    });

    expect((await getPack('pack-1'))?.title).toBe('Board paper');
    await saveFindingCitation(citation('pack-1'));
    expect(await listFindingCitations('pack-1')).toHaveLength(1);
  });
});

describe('working copies', () => {
  it('exports at version 4 with the findings and law, and imports them under the new id', async () => {
    await savePack(pack);
    await saveFindingCitation(citation('pack-1'));
    await saveLawCitation(lawCitation('pack-1'));

    const copy = await exportWorkingCopy('pack-1');
    expect(copy.formatVersion).toBe(4);
    expect(copy.findingCitations).toHaveLength(1);
    expect(copy.lawCitations).toHaveLength(1);

    await importWorkingCopy(copy, 'pack-9');
    const imported = await listFindingCitations('pack-9');
    expect(imported.map((c) => c.id)).toEqual(['pack-9:brief-1:finding-2']);
    expect(imported[0]!.finding.evidence).toEqual(finding.evidence);
    expect((await listLawCitations('pack-9')).map((c) => c.id)).toEqual(['pack-9:high-court-case']);
  });

  it('still imports a version 2 copy, which has no findings', async () => {
    const copy: WorkingCopy = {
      formatVersion: 2,
      pack,
      responses: [],
      snapshot: null,
      citations: [],
      exportedAt: '2026-12-01T00:00:00Z',
    };

    await expect(importWorkingCopy(copy, 'pack-2')).resolves.toBe('pack-2');
    expect(await listFindingCitations('pack-2')).toEqual([]);
  });

  it('refuses a copy from a version it does not know', async () => {
    const copy = { formatVersion: 5, pack } as unknown as WorkingCopy;

    await expect(importWorkingCopy(copy, 'pack-3')).rejects.toThrow(/different version/);
  });
});
