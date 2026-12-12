import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { PrepareTemplate } from '@platform/data';
import {
  getPack,
  listFindingCitations,
  saveFindingCitation,
  savePack,
  type StoredPack,
} from '@/lib/prepare/store';
import { PackEditor } from './PackEditor';

const template: PrepareTemplate = {
  id: 't1',
  slug: 'board-paper-treasury',
  version: '1.1',
  title: 'Board paper',
  artefactType: 'board_paper',
  clientType: 'corporate',
  regulatoryReferences: [],
  factsRequired: [],
  sections: [
    {
      id: 'market-context',
      prompt: 'What context does the board need about current conditions?',
      why: 'Boards read a single price as a recommendation.',
      facts: [],
      optional: false,
      acceptsCitations: false,
      acceptsFindings: true,
    },
    {
      id: 'precedent',
      prompt: 'How have other Australian entities implemented this?',
      why: 'A board asks who else has done this.',
      facts: [],
      optional: false,
      acceptsCitations: true,
      acceptsFindings: false,
    },
  ],
};

// A pack started before its template had a findings section.
const older: StoredPack = {
  id: 'pack-1',
  templateSlug: 'board-paper-treasury',
  templateVersion: '1.0',
  artefactType: 'board_paper',
  title: 'Board paper',
  status: 'in_progress',
  acceptsCitations: true,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

function editor() {
  return (
    <PackEditor
      template={template}
      facts={[]}
      absent={[]}
      factsFetchedAt="2026-12-12T00:00:00Z"
      identity={null}
      informationNotice="Information only."
      initialPackId="pack-1"
    />
  );
}

beforeEach(() => {
  indexedDB = new IDBFactory();
});

describe('PackEditor, findings cited from the Brief', () => {
  it('lists cited findings in the section that accepts them, and removes one', async () => {
    await savePack(older);
    await saveFindingCitation({
      id: 'pack-1:brief-1:finding-2',
      packId: 'pack-1',
      briefId: 'brief-1',
      briefDate: '2026-12-11',
      finding: {
        id: 'finding-2',
        findingType: 'streak',
        headline: 'Volatility (30d) has held for 10 consecutive days',
        detail: '',
        evidence: [],
        asAt: '2026-12-10',
        provenance: [{ sourceName: 'Coin Metrics', asAt: '2026-12-10', basis: 'derived' }],
      },
      citedAt: '2026-12-12T00:00:00Z',
    });

    render(editor());

    expect(await screen.findByText('Findings cited from the Brief (1)')).toBeInTheDocument();
    expect(screen.getByText('Brief of 2026-12-11')).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'Remove Volatility (30d) has held for 10 consecutive days' }),
    );
    expect(await screen.findByText('Findings cited from the Brief (0)')).toBeInTheDocument();
    expect(await listFindingCitations('pack-1')).toEqual([]);
  });

  it('marks an older pack as taking findings once its new template opens it', async () => {
    await savePack(older);
    render(editor());

    await screen.findByText('Findings cited from the Brief (0)');
    await waitFor(async () => expect((await getPack('pack-1'))?.acceptsFindings).toBe(true));
  });
});
