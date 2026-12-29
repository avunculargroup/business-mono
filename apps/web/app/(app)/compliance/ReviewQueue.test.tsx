import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReviewQueue, type QueueItem } from './ReviewQueue';
import type { GlossaryPreviewEntry, LibraryPreviewEntry } from './GlossaryPreview';

// This test is about reading an entry before reviewing it, so the actions the
// buttons call are stubbed rather than driven.
vi.mock('@/app/actions/complianceReviews', () => ({ recordLexReview: vi.fn() }));
vi.mock('@/app/actions/complianceEditing', () => ({
  createTemplateVersion: vi.fn(),
  updateTemplateBody: vi.fn(),
}));
vi.mock('@/app/actions/clientLibrary', () => ({ updateLibraryEntryBody: vi.fn() }));
vi.mock('@/app/actions/clientGlossary', () => ({ updateGlossaryEntryBody: vi.fn() }));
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

describe('ReviewQueue', () => {
  it('opens the whole glossary entry from its card', async () => {
    render(<ReviewQueue awaiting={[glossaryItem]} live={[]} glossary={{ g1: preview }} />);

    expect(screen.queryByText('Price over its 200-day average.')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Read entry' }));
    expect(screen.getByText('Price over its 200-day average.')).toBeInTheDocument();
    expect(screen.getByText('A reading of 1.0 means the price is level.')).toBeInTheDocument();
  });

  it('shows the entry while its review is being recorded', async () => {
    render(<ReviewQueue awaiting={[glossaryItem]} live={[]} glossary={{ g1: preview }} />);

    await userEvent.click(screen.getByRole('button', { name: 'Record review' }));
    expect(screen.getByText('Price over its 200-day average.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Record review and publish' })).toBeInTheDocument();
  });

  it('opens a library entry from its card, with its section and references', async () => {
    render(<ReviewQueue awaiting={[libraryItem]} live={[]} library={{ l1: libraryPreview }} />);

    expect(screen.queryByText('Custody body.')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Read entry' }));
    expect(screen.getByText('Custody body.')).toBeInTheDocument();
    expect(screen.getByText('Library / Custody')).toBeInTheDocument();
    expect(screen.getByText('ATO: SMSF crypto requirements')).toBeInTheDocument();
  });

  it('shows a library entry while its review is being recorded', async () => {
    render(<ReviewQueue awaiting={[libraryItem]} live={[]} library={{ l1: libraryPreview }} />);

    await userEvent.click(screen.getByRole('button', { name: 'Record review' }));
    expect(screen.getByText('Custody body.')).toBeInTheDocument();
  });

  it('offers no entry reader where there is no preview for the row', () => {
    render(<ReviewQueue awaiting={[libraryItem, lawItem]} live={[]} glossary={{ g1: preview }} />);

    expect(screen.queryByRole('button', { name: 'Read entry' })).not.toBeInTheDocument();
  });
});
