import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BriefEdition, EditionReview } from './briefEdition';

const publish = vi.fn();
const reinstate = vi.fn();
const approve = vi.fn();
const keep = vi.fn();
const dropQuote = vi.fn();
const rerunLex = vi.fn();
vi.mock('@/app/actions/briefHeadlines', () => ({
  dropBriefQuote: (...a: unknown[]) => dropQuote(...a),
  publishBriefEdition: (...a: unknown[]) => publish(...a),
  reinstateBriefHeadline: (...a: unknown[]) => reinstate(...a),
  approvePublisherHost: (...a: unknown[]) => approve(...a),
  keepBriefStory: (...a: unknown[]) => keep(...a),
  ignorePublisherHost: vi.fn(),
  withdrawBriefEdition: vi.fn(),
  withdrawBriefHeadline: vi.fn(),
  requestBriefLexRerun: (...a: unknown[]) => rerunLex(...a),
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
    site: null,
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
    quotes: [],
    quoteLive: false,
    noCredit: false,
    rerun: null,
    ...overrides,
  };
}

beforeEach(() => {
  dropQuote.mockReset();
  publish.mockReset();
  reinstate.mockReset();
  approve.mockReset();
  keep.mockReset();
  rerunLex.mockReset();
});

const imf = (overrides: Partial<EditionReview> = {}) =>
  review('imf', {
    verdict: 'withheld',
    eligibility: 'unvetted_publisher',
    sourceName: 'imf.org',
    site: { host: 'imf.org', platform: false, suggestion: 'approve', name: 'IMF', reason: 'The International Monetary Fund.', keptOnItsOwn: false },
    ...overrides,
  });
const linkedin = review('li', {
  verdict: 'withheld',
  eligibility: 'unvetted_publisher',
  sourceName: 'LinkedIn',
  site: { host: 'linkedin.com', platform: true, suggestion: null, name: 'LinkedIn', reason: null, keptOnItsOwn: false },
});

describe('BriefHeadlinesReview, new sites', () => {
  it("shows a new site's story with Lex's view of the site", () => {
    render(<BriefHeadlinesReview edition={edition({ reviews: [review('a'), imf(), linkedin] })} today="2026-12-24" />);

    expect(screen.getByText('New sites to vet')).toBeInTheDocument();
    expect(screen.getByText('Lex suggests approving IMF: The International Monetary Fund.')).toBeInTheDocument();
    expect(screen.getByText('LinkedIn is a platform, so each story is kept on its own')).toBeInTheDocument();
    // A platform offers no approval, only the story.
    expect(screen.getAllByRole('button', { name: 'Approve site' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Keep this story' })).toHaveLength(2);
  });

  it('approves the site and puts the story in, in one tap', async () => {
    approve.mockResolvedValue({ success: true, attributed: 3 });
    reinstate.mockResolvedValue({ success: true });
    render(<BriefHeadlinesReview edition={edition({ reviews: [review('a'), imf()] })} today="2026-12-24" />);

    await userEvent.click(screen.getByRole('button', { name: 'Approve site' }));

    expect(approve).toHaveBeenCalledWith('imf.org', 'IMF', 'internal_only');
    expect(reinstate).toHaveBeenCalledWith('imf');
    expect(await screen.findByRole('button', { name: 'Publish 2' })).toBeInTheDocument();
    expect(screen.queryByText('New sites to vet')).toBeNull();
  });

  it('keeps a platform story on its own', async () => {
    keep.mockResolvedValue({ success: true });
    render(<BriefHeadlinesReview edition={edition({ reviews: [linkedin] })} today="2026-12-24" />);

    await userEvent.click(screen.getByRole('button', { name: 'Keep this story' }));

    expect(keep).toHaveBeenCalledWith('li');
    expect(await screen.findByText(/Kept on its own/)).toBeInTheDocument();
  });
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

describe('BriefHeadlinesReview, the quote of the day', () => {
  const chosen = {
    id: 'q1',
    text: 'Our board asked who holds the keys before it asked anything else.',
    speakerName: 'Jane Citizen',
    speakerRole: 'CFO, Example Holdings',
    storyTitle: 'Headline a',
    verdict: 'chosen' as const,
    complianceClass: 'neutral',
    notes: null,
  };
  const forecast = {
    ...chosen,
    id: 'q2',
    text: 'Bitcoin will be far higher by the end of next year, mark my words.',
    verdict: 'withheld' as const,
    complianceClass: 'valuation_adjacent',
  };

  it('shows the chosen quote with the headlines and names it on the Publish button', () => {
    render(<BriefHeadlinesReview edition={edition({ quotes: [chosen, forecast] })} today="2026-12-24" />);

    expect(screen.getByText('“Our board asked who holds the keys before it asked anything else.”')).toBeInTheDocument();
    expect(screen.getByText('Jane Citizen, CFO, Example Holdings')).toBeInTheDocument();
    expect(screen.getByText('Goes out with the headlines when you publish')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publish 2 and the quote' })).toBeInTheDocument();
    expect(screen.getByText('1 other line set aside')).toBeInTheDocument();
    // Once for the withheld headline, once for the withheld line.
    expect(screen.getAllByText('Talks about price or valuation')).toHaveLength(2);
  });

  it('drops the quote before it goes out', async () => {
    dropQuote.mockResolvedValue({ success: true });
    render(<BriefHeadlinesReview edition={edition({ quotes: [chosen] })} today="2026-12-24" />);

    await userEvent.click(screen.getByRole('button', { name: 'Drop quote' }));

    expect(dropQuote).toHaveBeenCalledWith('ed-1');
    expect(screen.getByText('You dropped today’s quote.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publish 2' })).toBeInTheDocument();
  });

  it('withdraws a live quote', async () => {
    dropQuote.mockResolvedValue({ success: true });
    render(
      <BriefHeadlinesReview
        edition={edition({ status: 'published', quotes: [chosen], quoteLive: true })}
        today="2026-12-24"
      />,
    );

    expect(screen.getByText('Subscribers can see it now')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Withdraw quote' }));
    expect(dropQuote).toHaveBeenCalledWith('ed-1');
  });

  it('says so on a day with no quote', () => {
    render(<BriefHeadlinesReview edition={edition()} today="2026-12-24" />);

    expect(screen.getByText('No quote today. Nothing in the stories was suitable.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publish 2' })).toBeInTheDocument();
  });
});

describe('BriefHeadlinesReview with no model credit', () => {
  const unchecked = edition({
    noCredit: true,
    reviews: [
      review('p', { verdict: 'withheld', complianceClass: null, complianceNotes: 'Not checked: the model ran out of credit' }),
      review('t', {
        verdict: 'dropped',
        origin: 'top_up',
        complianceClass: null,
        complianceNotes: 'Left out: no model credit to check it',
      }),
    ],
  });

  it('says Lex did not run and offers to run it again', async () => {
    rerunLex.mockResolvedValue({ success: true });
    render(<BriefHeadlinesReview edition={unchecked} today="2026-12-24" />);

    expect(screen.getByRole('status')).toHaveTextContent('the model ran out of credit');
    expect(screen.getByText('Not checked by Lex')).toBeInTheDocument();
    expect(screen.getByText('Left out: no model credit to check it')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Run Lex again' }));
    expect(rerunLex).toHaveBeenCalledWith('ed-1');
    expect(screen.getByRole('status')).toHaveTextContent('Lex is checking them again');
    expect(screen.queryByRole('button', { name: 'Run Lex again' })).not.toBeInTheDocument();
  });

  it('shows why the last try failed', () => {
    render(
      <BriefHeadlinesReview
        edition={{ ...unchecked, rerun: { status: 'failed', error: 'The model is still out of credit.' } }}
        today="2026-12-24"
      />,
    );
    expect(screen.getByText('Last try: The model is still out of credit.')).toBeInTheDocument();
  });

  it('shows no notice on a normal run', () => {
    render(<BriefHeadlinesReview edition={edition()} today="2026-12-24" />);
    expect(screen.queryByRole('button', { name: 'Run Lex again' })).not.toBeInTheDocument();
  });
});
