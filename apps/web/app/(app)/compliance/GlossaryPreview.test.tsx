import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GlossaryPreview, ReadEntryButton, type GlossaryPreviewEntry } from './GlossaryPreview';

function entry(overrides: Partial<GlossaryPreviewEntry> = {}): GlossaryPreviewEntry {
  return {
    term: 'Mayer Multiple',
    category: 'indicators',
    summary: 'Bitcoin’s price divided by its own 200-day moving average.',
    body: 'A reading of 1.0 means the price is level.\n\n## How it is worked out\n\nPrice over the average.',
    aliases: ['Mayer Multiple'],
    metricKeys: ['mayer_multiple'],
    links: [
      {
        id: 'k1', kind: 'article', title: 'Approved one', url: 'https://example.invalid/1',
        sourceName: 'CoinDesk', lengthNote: '3 min read', status: 'approved',
      },
      {
        id: 'k2', kind: 'video', title: 'Waiting one', url: 'https://example.invalid/2',
        sourceName: 'A channel', lengthNote: null, status: 'proposed',
      },
      {
        id: 'k3', kind: 'article', title: 'Withdrawn one', url: 'https://example.invalid/3',
        sourceName: 'Elsewhere', lengthNote: null, status: 'withdrawn',
      },
    ],
    related: [
      { slug: '200-day-moving-average', term: '200-day moving average', status: 'published' },
      { slug: '200-week-moving-average', term: '200-week moving average', status: 'draft' },
      { slug: 'not-written-yet', term: null, status: null },
    ],
    ...overrides,
  };
}

describe('GlossaryPreview', () => {
  it('shows the whole entry: summary, body as prose, where it appears, explainers and related terms', () => {
    render(<GlossaryPreview entry={entry()} />);

    expect(screen.getByRole('heading', { name: 'Mayer Multiple' })).toBeInTheDocument();
    expect(screen.getByText('Glossary / Indicators')).toBeInTheDocument();
    expect(screen.getByText(/divided by its own 200-day moving average/)).toBeInTheDocument();
    expect(screen.getByText('A reading of 1.0 means the price is level.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'How it is worked out' })).toBeInTheDocument();
    expect(screen.getByText('mayer_multiple')).toBeInTheDocument();
    expect(screen.getByText(/Headlines and the Report when they use: Mayer Multiple/)).toBeInTheDocument();
  });

  it('says which explainers a subscriber will see, and leaves withdrawn ones out', () => {
    render(<GlossaryPreview entry={entry()} />);

    const approved = screen.getByRole('link', { name: /Approved one/ }).closest('li')!;
    const waiting = screen.getByRole('link', { name: /Waiting one/ }).closest('li')!;
    expect(approved).toHaveTextContent('Shows in Minute');
    expect(waiting).toHaveTextContent('Not approved yet');
    expect(screen.queryByText(/Withdrawn one/)).not.toBeInTheDocument();
  });

  it('marks related terms that will not show yet', () => {
    render(<GlossaryPreview entry={entry()} />);

    expect(screen.getByText('200-day moving average')).toBeInTheDocument();
    expect(screen.getByText(/200-week moving average \(shows once that entry is published\)/)).toBeInTheDocument();
    expect(screen.getByText(/not-written-yet \(no entry with this slug yet\)/)).toBeInTheDocument();
  });

  it('says so when an entry has nothing to link from and no explainers', () => {
    render(<GlossaryPreview entry={entry({ aliases: [], metricKeys: [], links: [], related: [] })} />);

    expect(screen.getByText(/Nowhere yet/)).toBeInTheDocument();
    expect(screen.getByText(/None yet/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Related terms' })).not.toBeInTheDocument();
  });
});

describe('ReadEntryButton', () => {
  it('reads as open or closed and toggles', async () => {
    const onToggle = vi.fn();
    const { rerender } = render(<ReadEntryButton reading={false} onToggle={onToggle} />);

    const button = screen.getByRole('button', { name: 'Read entry' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(button);
    expect(onToggle).toHaveBeenCalledOnce();

    rerender(<ReadEntryButton reading onToggle={onToggle} />);
    expect(screen.getByRole('button', { name: 'Close entry' })).toHaveAttribute('aria-expanded', 'true');
  });
});
