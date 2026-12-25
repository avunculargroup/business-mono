import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { Finding } from '@platform/data';
import { listFindingCitations, savePack, type StoredPack } from '@/lib/prepare/store';
import { CiteFinding } from './CiteFinding';
import { FindingList } from './Edition';

const finding: Finding = {
  id: 'finding-2',
  findingType: 'streak',
  headline: 'Volatility (30d) has held between 46.9 and 51.8 for 10 consecutive days',
  detail: '',
  evidence: [{ label: 'Held for', value: '10 consecutive days' }],
  asAt: '2026-12-10',
  provenance: [{ sourceName: 'Coin Metrics', asAt: '2026-12-10', basis: 'derived' }],
};

function pack(overrides: Partial<StoredPack>): StoredPack {
  return {
    id: 'pack-1',
    templateSlug: 'board-paper-treasury',
    templateVersion: '1.1',
    artefactType: 'board_paper',
    title: 'Board paper',
    status: 'in_progress',
    acceptsFindings: true,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

beforeEach(() => {
  indexedDB = new IDBFactory();
});

describe('CiteFinding', () => {
  it('says there is no pack when none takes findings', async () => {
    // A trustee minute, and a finished board paper: neither is offered.
    await savePack(pack({ id: 'minute', title: 'Minute', acceptsFindings: false }));
    await savePack(pack({ id: 'done', status: 'complete' }));

    render(<CiteFinding finding={finding} briefId="brief-1" briefDate="2026-12-11" />);

    expect(await screen.findByText('No pack to cite into')).toBeInTheDocument();
  });

  it('cites into a pack, records the edition, and removes on a second press', async () => {
    await savePack(pack({}));
    render(<CiteFinding finding={finding} briefId="brief-1" briefDate="2026-12-11" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Cite in a pack' }));
    fireEvent.click(screen.getByRole('button', { name: /Board paper/ }));

    await waitFor(async () => {
      const [citation] = await listFindingCitations('pack-1');
      expect(citation?.briefDate).toBe('2026-12-11');
      expect(citation?.finding.evidence).toEqual(finding.evidence);
    });
    expect(await screen.findByRole('button', { name: 'Cited in 1' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Board paper/ }));
    await waitFor(async () => expect(await listFindingCitations('pack-1')).toEqual([]));
  });

  it('shows a finding already cited as cited', async () => {
    await savePack(pack({}));
    const { unmount } = render(
      <CiteFinding finding={finding} briefId="brief-1" briefDate="2026-12-11" />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Cite in a pack' }));
    fireEvent.click(screen.getByRole('button', { name: /Board paper/ }));
    await screen.findByRole('button', { name: 'Cited in 1' });
    unmount();

    render(<CiteFinding finding={finding} briefId="brief-1" briefDate="2026-12-11" />);
    expect(await screen.findByRole('button', { name: 'Cited in 1' })).toBeInTheDocument();
  });

  it('treats the same finding in another edition as a different citation', async () => {
    await savePack(pack({}));
    const { unmount } = render(
      <CiteFinding finding={finding} briefId="brief-1" briefDate="2026-12-11" />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Cite in a pack' }));
    fireEvent.click(screen.getByRole('button', { name: /Board paper/ }));
    await screen.findByRole('button', { name: 'Cited in 1' });
    unmount();

    render(<CiteFinding finding={finding} briefId="brief-2" briefDate="2026-12-12" />);
    expect(await screen.findByRole('button', { name: 'Cite in a pack' })).toBeInTheDocument();
  });
});

describe('FindingList', () => {
  it('offers no cite action on a finding without a source', async () => {
    await savePack(pack({}));
    render(
      <FindingList
        findings={[finding, { ...finding, id: 'unsourced', headline: 'No source', provenance: [] }]}
        briefId="brief-1"
        briefDate="2026-12-11"
      />,
    );

    expect(await screen.findAllByRole('button', { name: 'Cite in a pack' })).toHaveLength(1);
    expect(screen.getByText('Source not attached')).toBeInTheDocument();
  });
});
