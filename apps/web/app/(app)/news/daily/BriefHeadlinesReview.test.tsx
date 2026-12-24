import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BriefEdition, EditionReview } from './briefEdition';

const publish = vi.fn();
const reinstate = vi.fn();
vi.mock('@/app/actions/briefHeadlines', () => ({
  publishBriefEdition: (...a: unknown[]) => publish(...a),
  reinstateBriefHeadline: (...a: unknown[]) => reinstate(...a),
  withdrawBriefEdition: vi.fn(),
  withdrawBriefHeadline: vi.fn(),
}));
vi.mock('@platform/ui/ToastProvider', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));

const { BriefHeadlinesReview } = await import('./BriefHeadlinesReview');

function review(id: string, overrides: Partial<EditionReview> = {}): EditionReview {
  return {
    id,
    title: `Headline ${id}`,
    sourceName: 'Example Wire',
    url: `https://example.com/${id}`,
    eligibility: 'eligible',
    complianceClass: 'neutral',
    complianceNotes: null,
    verdict: 'neutral',
    origin: 'curated',
    ...overrides,
  };
}

function edition(overrides: Partial<BriefEdition> = {}): BriefEdition {
  return {
    id: 'ed-1',
    editionDate: '2026-12-24',
    status: 'pending',
    publishedAt: null,
    reviews: [
      review('a'),
      review('b'),
      review('w', { verdict: 'withheld', complianceClass: 'valuation_adjacent', complianceNotes: 'Predicts a price' }),
      review('d', { verdict: 'dropped', eligibility: 'unvetted_publisher', complianceClass: null }),
    ],
    headlines: [],
    ...overrides,
  };
}

beforeEach(() => {
  publish.mockReset();
  reinstate.mockReset();
});

describe('BriefHeadlinesReview', () => {
  it('holds a pending edition for a founder, with what Lex withheld and why', () => {
    render(<BriefHeadlinesReview edition={edition()} today="2026-12-24" />);

    expect(screen.getByText('Waiting for you')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publish 2' })).toBeInTheDocument();
    expect(screen.getByText('Talks about price or valuation')).toBeInTheDocument();
    expect(screen.getByText('Predicts a price')).toBeInTheDocument();
    expect(screen.getByText('1 not eligible')).toBeInTheDocument();
    expect(screen.getByText('Publisher not vetted yet')).toBeInTheDocument();
  });

  it('shows the edition as live once published', async () => {
    publish.mockResolvedValue({ success: true, status: 'published', headlines: 2 });
    render(<BriefHeadlinesReview edition={edition()} today="2026-12-24" />);

    await userEvent.click(screen.getByRole('button', { name: 'Publish 2' }));

    expect(publish).toHaveBeenCalledWith('ed-1');
    expect(await screen.findByText('Live in Minute', { selector: 'span' })).toBeInTheDocument();
  });

  it('marks a reinstated title, which then counts towards publishing', async () => {
    reinstate.mockResolvedValue({ success: true });
    render(<BriefHeadlinesReview edition={edition()} today="2026-12-24" />);

    await userEvent.click(screen.getByRole('button', { name: 'Reinstate' }));

    expect(reinstate).toHaveBeenCalledWith('w');
    expect(await screen.findByRole('button', { name: 'Publish 3' })).toBeInTheDocument();
  });

  it('offers to publish a quiet day when nothing passed', () => {
    render(<BriefHeadlinesReview edition={edition({ reviews: [] })} today="2026-12-24" />);
    expect(screen.getByRole('button', { name: 'Publish as a quiet day' })).toBeInTheDocument();
  });

  it('marks a live headline that links to a paywalled page', () => {
    render(
      <BriefHeadlinesReview
        edition={edition({
          status: 'published',
          headlines: [
            {
              id: 'h1',
              title: 'A locked story',
              sourceName: 'Example Wire',
              sourceUrl: 'https://example.com/p',
              category: 'macro',
              paywalled: true,
              withdrawn: false,
            },
          ],
        })}
        today="2026-12-24"
      />,
    );
    expect(screen.getByText(/· Paywall/)).toBeInTheDocument();
  });

  it('says when there is no edition yet', () => {
    render(<BriefHeadlinesReview edition={null} today="2026-12-24" />);
    expect(screen.getByText(/No edition yet/)).toBeInTheDocument();
  });
});
