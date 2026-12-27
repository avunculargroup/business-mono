import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const { recordStandingCheck } = vi.hoisted(() => ({
  recordStandingCheck: vi.fn(async () => ({ success: true })),
}));
vi.mock('@/app/actions/clientLaw', () => ({
  addLawSource: vi.fn(async () => ({ success: true })),
  createLawEntry: vi.fn(async () => ({ success: true })),
  removeLawSource: vi.fn(async () => ({ success: true })),
  recordStandingCheck,
}));

import { LawEntries, checkIsDue, type LawEntryRow } from './LawEntries';

function entry(over: Partial<LawEntryRow> = {}): LawEntryRow {
  return {
    id: 'l1',
    slug: 'asic-v-web3-ventures',
    kind: 'case',
    title: 'ASIC v Web3 Ventures',
    citation: '[2026] HCA 21',
    standing: 'current',
    standingNote: null,
    standingCheckedAt: '2026-12-27T00:00:00Z',
    standingCheckDue: '2027-03-27',
    clientType: 'both',
    status: 'published',
    sources: [{ id: 's1', title: 'Judgment', url: 'https://hcourt.gov.au/x', sourceName: 'High Court', isPrimary: true }],
    ...over,
  };
}

describe('checkIsDue', () => {
  it('is due on and after the due day, and never for an archived entry', () => {
    expect(checkIsDue(entry(), '2027-03-26')).toBe(false);
    expect(checkIsDue(entry(), '2027-03-27')).toBe(true);
    expect(checkIsDue(entry({ status: 'archived' }), '2027-04-01')).toBe(false);
    expect(checkIsDue(entry({ standingCheckDue: null }), '2027-04-01')).toBe(false);
  });
});

describe('LawEntries', () => {
  it('says which entry is due for a standing check', () => {
    render(<LawEntries entries={[entry()]} today="2027-04-01" />);
    expect(screen.getByRole('status')).toHaveTextContent('The standing of ASIC v Web3 Ventures is due for a check.');
  });

  it('warns when no source is marked primary', () => {
    render(
      <LawEntries
        entries={[entry({ sources: [{ id: 's2', title: 'Release', url: 'https://asic.gov.au/x', sourceName: 'ASIC', isPrimary: false }] })]}
        today="2027-01-01"
      />,
    );
    expect(screen.getByText(/cannot publish yet/)).toBeInTheDocument();
  });

  it('asks what changed once the standing moves, and records the check', async () => {
    render(<LawEntries entries={[entry()]} today="2027-01-01" />);
    await userEvent.click(screen.getByRole('button', { name: 'Check standing' }));

    expect(screen.queryByLabelText('What changed, for the history')).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Standing'), 'under_appeal');
    await userEvent.type(screen.getByLabelText('What changed, for the history'), 'Special leave granted');
    await userEvent.click(screen.getByRole('button', { name: 'Record check' }));

    expect(recordStandingCheck).toHaveBeenCalledWith({
      id: 'l1',
      standing: 'under_appeal',
      standingNote: '',
      historyNote: 'Special leave granted',
    });
  });
});
