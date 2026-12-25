import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { Fact } from '@platform/data';
import { savePack, type StoredPack } from '@/lib/prepare/store';
import { CiteInAPack } from './CiteInAPack';

const fact: Fact = {
  key: 'custody',
  label: 'Custody',
  value: 'Held with a regulated exchange and custodian',
  asAt: '2026-07-31',
  sourceName: 'Annual report',
  basis: 'reported',
  complianceClass: 'neutral',
};

const pack: StoredPack = {
  id: 'pack-1',
  templateSlug: 'board-paper-treasury',
  templateVersion: '1.1',
  artefactType: 'board_paper',
  title: 'Board paper — bitcoin as a treasury asset',
  status: 'in_progress',
  acceptsCitations: true,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

/** jsdom has no layout: give the button a place and the menu a width. */
function layout({ left, right, viewport }: { left: number; right: number; viewport: number }) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left,
    right,
    top: 0,
    bottom: 44,
    width: right - left,
    height: 44,
    x: left,
    y: 0,
    toJSON: () => ({}),
  });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(220);
  vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(viewport);
}

beforeEach(async () => {
  indexedDB = new IDBFactory();
  await savePack(pack);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('CiteInAPack', () => {
  it('opens from the button’s left edge on a phone, so the menu stays on screen', async () => {
    // A 402px iPhone with the row wrapped: the button sits at 105-191px.
    layout({ left: 105, right: 191, viewport: 402 });
    render(<CiteInAPack fact={fact} entitySlug="333d" entityName="333D Limited" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Cite in a pack' }));

    expect(screen.getByRole('group', { name: 'Cite Custody' })).toHaveAttribute('data-side', 'start');
  });

  it('keeps the desktop placement when the button is at the right of a wide row', async () => {
    layout({ left: 1100, right: 1200, viewport: 1440 });
    render(<CiteInAPack fact={fact} entitySlug="333d" entityName="333D Limited" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Cite in a pack' }));

    expect(screen.getByRole('group', { name: 'Cite Custody' })).toHaveAttribute('data-side', 'end');
  });
});
