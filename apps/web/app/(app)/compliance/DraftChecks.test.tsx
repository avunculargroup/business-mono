import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const { requestLibraryDraft, retryLibraryBrief } = vi.hoisted(() => ({
  requestLibraryDraft: vi.fn(async () => ({ success: true })),
  retryLibraryBrief: vi.fn(async () => ({ success: true })),
}));

vi.mock('@/app/actions/clientLibrary', () => ({
  createLibraryEntry: vi.fn(),
  createLibrarySection: vi.fn(),
  updateLibraryEntryBody: vi.fn(),
  requestLibraryDraft,
  retryLibraryBrief,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/app/actions/complianceReviews', () => ({ recordLexReview: vi.fn() }));
vi.mock('@/app/actions/complianceEditing', () => ({ createTemplateVersion: vi.fn(), updateTemplateBody: vi.fn() }));
vi.mock('@/app/actions/clientGlossary', () => ({ updateGlossaryEntryBody: vi.fn() }));
vi.mock('@/app/actions/clientLaw', () => ({
  updateLawEntryBody: vi.fn(),
  recordStandingCheck: vi.fn(),
  addLawSource: vi.fn(),
  createLawEntry: vi.fn(),
  removeLawSource: vi.fn(),
}));

import { ReviewQueue, type QueueItem } from './ReviewQueue';
import { LibrarySections } from './LibrarySections';

function drafted(overrides: Partial<QueueItem> = {}): QueueItem {
  return {
    id: 'e1',
    slug: 'sole-purpose-test',
    title: 'The sole purpose test',
    status: 'lex_review',
    lexReviewedAt: null,
    reviewDueDate: null,
    kind: 'library',
    detail: 'Library entry',
    body: 'Body.',
    checks: {
      lex: {
        passes: false,
        rationale: 'One line reads as a step to take.',
        flags: [{ quote: 'trustees should hold', issue: 'Reads as a recommendation.' }],
        suggestedRewrite: 'Trustees decide what the fund holds.',
      },
      copyFlags: [{ rule: '"should"', match: 'should' }],
      sources: [
        { url: 'https://www.ato.gov.au/a', title: 'ATO guidance', read: true },
        { url: 'https://www.ato.gov.au/b', title: null, read: false },
      ],
    },
    ...overrides,
  };
}

describe('a drafted library entry in the queue', () => {
  it("shows Lex's verdict, the copy check and the sources beside the draft", () => {
    render(<ReviewQueue awaiting={[drafted()]} live={[]} />);

    // The list says it was flagged; the reader says what was found.
    expect(screen.getByRole('button', { name: /The sole purpose test.*Flagged/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /The sole purpose test/ }));
    expect(screen.getByText('Drafted by Charlie. Lex flagged this draft.')).toBeInTheDocument();
    expect(screen.getByText(/Reads as a recommendation/)).toBeInTheDocument();
    expect(screen.getByText('Trustees decide what the fund holds.')).toBeInTheDocument();
    expect(screen.getByText('The copy check found 1 thing:')).toBeInTheDocument();
    expect(screen.getByText('Drafted from 1 of 2 sources')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ATO guidance' })).toHaveAttribute('href', 'https://www.ato.gov.au/a');
    expect(screen.getByText(/could not be read/)).toBeInTheDocument();
  });

  it('shows nothing extra for an entry typed in by hand', () => {
    render(<ReviewQueue awaiting={[drafted({ checks: null })]} live={[]} />);
    fireEvent.click(screen.getByRole('button', { name: /The sole purpose test/ }));

    expect(screen.queryByText(/Drafted by Charlie/)).not.toBeInTheDocument();
  });
});

describe('briefs in the library section', () => {
  const section = {
    id: 'sec-1',
    key: 'smsf_rules',
    title: 'SMSF rules that apply',
    clientType: 'smsf',
    entries: [],
    briefs: [
      { id: 'b1', title: 'In-house assets', status: 'pending', error: null },
      { id: 'b2', title: 'Sole purpose', status: 'failed', error: 'None of the sources could be read.' },
    ],
  };

  it('shows where each brief is, and offers a retry only on a failed one', async () => {
    render(<LibrarySections sections={[section]} />);

    expect(screen.getByText('Waiting for Charlie')).toBeInTheDocument();
    expect(screen.getByText(/None of the sources could be read/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(retryLibraryBrief).toHaveBeenCalledWith('b2'));
  });

  it('sends a brief with one source per line', async () => {
    render(<LibrarySections sections={[section]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Draft with Charlie' }));
    fireEvent.change(screen.getByLabelText('Working title'), { target: { value: 'The sole purpose test' } });
    fireEvent.change(screen.getByLabelText('What to cover'), { target: { value: 'What it requires.' } });
    fireEvent.change(screen.getByLabelText('Sources'), {
      target: { value: 'https://www.ato.gov.au/a\nhttps://www.ato.gov.au/b' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send to Charlie' }));

    await waitFor(() =>
      expect(requestLibraryDraft).toHaveBeenCalledWith({
        sectionId: 'sec-1',
        title: 'The sole purpose test',
        scope: 'What it requires.',
        sourceUrls: ['https://www.ato.gov.au/a', 'https://www.ato.gov.au/b'],
      }),
    );
  });
});
