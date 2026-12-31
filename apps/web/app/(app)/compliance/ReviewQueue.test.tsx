import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReviewQueue, type QueueItem } from './ReviewQueue';
import type { GlossaryPreviewEntry, LibraryPreviewEntry } from './GlossaryPreview';
import type { LawEntryRow } from './LawEntries';

// This test is about reading an entry before reviewing it, so the actions the
// buttons call are stubbed rather than driven.
const { refresh, recordLexReview } = vi.hoisted(() => ({
  refresh: vi.fn(),
  recordLexReview: vi.fn(async () => ({ success: true })),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('@/app/actions/complianceReviews', () => ({ recordLexReview }));
vi.mock('@/app/actions/complianceEditing', () => ({
  createTemplateVersion: vi.fn(),
  updateTemplateBody: vi.fn(),
}));
vi.mock('@/app/actions/clientLibrary', () => ({ updateLibraryEntryBody: vi.fn() }));
vi.mock('@/app/actions/clientGlossary', () => ({ updateGlossaryEntryBody: vi.fn() }));
vi.mock('@/app/actions/clientLaw', () => ({
  updateLawEntryBody: vi.fn(),
  recordStandingCheck: vi.fn(),
  addLawSource: vi.fn(),
  createLawEntry: vi.fn(),
  removeLawSource: vi.fn(),
}));
vi.mock('./BodyEditor', () => ({ BodyEditor: () => <div /> }));

const glossaryItem: QueueItem = {
  id: 'g1',
  slug: 'mayer-multiple',
  title: 'Mayer Multiple',
  status: 'draft',
  lexReviewedAt: null,
  reviewDueDate: null,
  kind: 'glossary',
  detail: 'Glossary entry',
  body: 'A reading of 1.0 means the price is level.',
};

const libraryItem: QueueItem = {
  id: 'l1',
  slug: 'what-is-custody',
  title: 'What is custody',
  status: 'draft',
  lexReviewedAt: null,
  reviewDueDate: null,
  kind: 'library',
  detail: 'Library entry',
  body: 'Custody body.',
};

const preview: GlossaryPreviewEntry = {
  term: 'Mayer Multiple',
  category: 'indicators',
  summary: 'Price over its 200-day average.',
  body: 'A reading of 1.0 means the price is level.',
  aliases: [],
  metricKeys: ['mayer_multiple'],
  links: [],
  related: [],
};

const libraryPreview: LibraryPreviewEntry = {
  sectionTitle: 'Custody',
  title: 'What is custody',
  body: 'Custody body.',
  references: ['ATO: SMSF crypto requirements'],
};

const lawItem: QueueItem = {
  id: 'w1',
  slug: 'asic-v-web3-ventures',
  title: 'ASIC v Web3 Ventures',
  status: 'draft',
  lexReviewedAt: null,
  reviewDueDate: null,
  kind: 'law',
  detail: 'Law and rulings',
  body: 'Law body.',
};

/** Puts the page at a tablet or desktop width, where the reader sits beside the list. */
function wideScreen() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(min-width: 768px)',
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('ReviewQueue', () => {
  it('opens on the Review tab, with counts on Review and Live', () => {
    render(<ReviewQueue awaiting={[glossaryItem, libraryItem]} live={[lawItem]} />);

    expect(screen.getByRole('tab', { name: /Review\s*2/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /Live\s*1/ })).toHaveAttribute('aria-selected', 'false');
  });

  it('keeps the setup sections in their own tab', async () => {
    render(
      <ReviewQueue awaiting={[glossaryItem]} live={[]}>
        <p>Company profile form</p>
      </ReviewQueue>,
    );

    expect(screen.getByText('Company profile form')).not.toBeVisible();
    await userEvent.click(screen.getByRole('tab', { name: 'Setup' }));
    expect(screen.getByText('Company profile form')).toBeVisible();
    expect(window.location.hash).toBe('#setup');
  });

  it('on a phone, opens the whole glossary entry when its row is tapped', async () => {
    render(<ReviewQueue awaiting={[glossaryItem]} live={[]} glossary={{ g1: preview }} />);

    expect(screen.queryByText('Price over its 200-day average.')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Mayer Multiple/ }));
    expect(screen.getByText('Price over its 200-day average.')).toBeInTheDocument();
    expect(screen.getByText('A reading of 1.0 means the price is level.')).toBeInTheDocument();
  });

  it('goes back to the list from the reader', async () => {
    render(<ReviewQueue awaiting={[glossaryItem]} live={[]} glossary={{ g1: preview }} />);

    await userEvent.click(screen.getByRole('button', { name: /Mayer Multiple/ }));
    await userEvent.click(screen.getByRole('button', { name: 'All entries' }));
    expect(screen.queryByText('Price over its 200-day average.')).not.toBeInTheDocument();
  });

  it('beside the list, shows the first entry without a tap', () => {
    wideScreen();
    render(<ReviewQueue awaiting={[glossaryItem, libraryItem]} live={[]} glossary={{ g1: preview }} />);

    expect(screen.getByText('Price over its 200-day average.')).toBeInTheDocument();
    expect(screen.getByText('1 of 2')).toBeInTheDocument();
  });

  it('shows the entry while its review is being recorded', async () => {
    wideScreen();
    render(<ReviewQueue awaiting={[glossaryItem]} live={[]} glossary={{ g1: preview }} />);

    await userEvent.click(screen.getByRole('button', { name: 'Review and publish' }));
    expect(screen.getByText('Price over its 200-day average.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Record review and publish' })).toBeInTheDocument();
  });

  it('opens a library entry with its section and references', async () => {
    render(<ReviewQueue awaiting={[libraryItem]} live={[]} library={{ l1: libraryPreview }} />);

    expect(screen.queryByText('Custody body.')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /What is custody/ }));
    expect(screen.getByText('Custody body.')).toBeInTheDocument();
    expect(screen.getByText('Library / Custody')).toBeInTheDocument();
    expect(screen.getByText('ATO: SMSF crypto requirements')).toBeInTheDocument();
  });

  it('shows the source where there is no preview for the row', async () => {
    render(<ReviewQueue awaiting={[lawItem]} live={[]} />);

    await userEvent.click(screen.getByRole('button', { name: /ASIC v Web3 Ventures/ }));
    expect(screen.getByText('Law body.')).toBeInTheDocument();
  });

  it('filters the list by kind, with a count on each', async () => {
    render(<ReviewQueue awaiting={[glossaryItem, libraryItem, lawItem]} live={[]} />);

    const filters = screen.getByRole('group', { name: 'Show' });
    expect(within(filters).getByRole('button', { name: /All\s*3/ })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(within(filters).getByRole('button', { name: /Library\s*1/ }));
    expect(screen.getByRole('button', { name: /What is custody/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Mayer Multiple/ })).not.toBeInTheDocument();
  });

  it('steps to the next entry from the reader', async () => {
    wideScreen();
    render(
      <ReviewQueue
        awaiting={[glossaryItem, libraryItem]}
        live={[]}
        glossary={{ g1: preview }}
        library={{ l1: libraryPreview }}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Next entry' }));
    expect(screen.getByText('Custody body.')).toBeInTheDocument();
    expect(screen.getByText('2 of 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next entry' })).toBeDisabled();
  });

  it('moves to the entry that takes its place once one is published', () => {
    wideScreen();
    const { rerender } = render(
      <ReviewQueue
        awaiting={[glossaryItem, libraryItem]}
        live={[]}
        glossary={{ g1: preview }}
        library={{ l1: libraryPreview }}
      />,
    );
    expect(screen.getByText('1 of 2')).toBeInTheDocument();

    rerender(<ReviewQueue awaiting={[libraryItem]} live={[]} library={{ l1: libraryPreview }} />);
    expect(screen.getByText('Custody body.')).toBeInTheDocument();
    expect(screen.getByText('1 of 1')).toBeInTheDocument();
  });
  it('asks for a standing check before a law entry can be published', async () => {
    const lawEntry: LawEntryRow = {
      id: 'w1',
      slug: 'asic-v-web3-ventures',
      kind: 'case',
      title: 'ASIC v Web3 Ventures',
      citation: '[2026] HCA 21',
      standing: 'current',
      standingNote: null,
      standingCheckedAt: null,
      standingCheckDue: null,
      clientType: 'both',
      status: 'draft',
      sources: [],
    };
    render(<ReviewQueue awaiting={[lawItem]} live={[]} law={{ w1: lawEntry }} />);

    await userEvent.click(screen.getByRole('button', { name: /ASIC v Web3 Ventures/ }));
    expect(screen.getByText(/Not checked yet/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Review and publish' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Check standing' }));
    expect(screen.getByRole('button', { name: 'Record check' })).toBeInTheDocument();
  });

  it('offers publishing once the standing has been checked', async () => {
    const lawEntry: LawEntryRow = {
      id: 'w1',
      slug: 'asic-v-web3-ventures',
      kind: 'case',
      title: 'ASIC v Web3 Ventures',
      citation: '[2026] HCA 21',
      standing: 'current',
      standingNote: null,
      standingCheckedAt: '2026-12-31T00:00:00Z',
      standingCheckDue: '2027-03-31',
      clientType: 'both',
      status: 'draft',
      sources: [],
    };
    render(<ReviewQueue awaiting={[lawItem]} live={[]} law={{ w1: lawEntry }} />);

    await userEvent.click(screen.getByRole('button', { name: /ASIC v Web3 Ventures/ }));
    expect(screen.getByText(/Standing: Current, checked 2026-12-31/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Review and publish' })).toBeInTheDocument();
  });
  it('says which live version publishing a template replaces', async () => {
    wideScreen();
    const templateItem: QueueItem = {
      id: 't2',
      slug: 'board-paper-treasury',
      title: 'Board paper',
      status: 'draft',
      lexReviewedAt: null,
      reviewDueDate: null,
      kind: 'template',
      detail: 'board paper · corporate · v1.1',
      body: 'Template body.',
      version: '1.1',
      replacesVersion: '1.0',
    };
    render(<ReviewQueue awaiting={[templateItem]} live={[]} />);

    await userEvent.click(screen.getByRole('button', { name: 'Review and publish' }));
    expect(screen.getByText(/Publishing replaces version 1.0, which is live now/)).toBeInTheDocument();
  });
  it('takes a published entry off the list at once and opens the next one', async () => {
    wideScreen();
    render(
      <ReviewQueue
        awaiting={[glossaryItem, libraryItem]}
        live={[]}
        glossary={{ g1: preview }}
        library={{ l1: libraryPreview }}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Review and publish' }));
    await userEvent.type(screen.getByLabelText('What did you review, and what did you conclude?'), 'Read in full.');
    await userEvent.click(screen.getByRole('button', { name: 'Record review and publish' }));

    // Even before fresh data arrives, which on a phone did not always happen.
    expect(await screen.findByText(/Published Mayer Multiple/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Mayer Multiple/ })).not.toBeInTheDocument();
    expect(screen.getByText('Custody body.')).toBeInTheDocument();
    expect(screen.getByText('1 of 1')).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
  });

  it('keeps the entry open and says why when publishing fails', async () => {
    wideScreen();
    recordLexReview.mockResolvedValueOnce({ error: 'Add a note saying what you reviewed before publishing.' } as never);
    render(<ReviewQueue awaiting={[glossaryItem]} live={[]} glossary={{ g1: preview }} />);

    await userEvent.click(screen.getByRole('button', { name: 'Review and publish' }));
    await userEvent.click(screen.getByRole('button', { name: 'Record review and publish' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Add a note');
    expect(screen.getByRole('button', { name: /Mayer Multiple/ })).toBeInTheDocument();
  });
});
