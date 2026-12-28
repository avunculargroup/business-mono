import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const orFilter = vi.fn();
let runRow: Record<string, unknown> | null = null;
// When set, the runs read returns these (newest first) instead of runRow alone.
let runList: Record<string, unknown>[] | null = null;

// One builder serves both reads: newsletter_runs (via .or) and
// workflow_progress (via .eq). Every method chains; maybeSingle resolves.
function builder(table: string) {
  const b: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'is', 'order', 'limit']) b[m] = () => b;
  // The runs read ends at .limit() and is awaited as a list.
  b.then = (resolve: (v: unknown) => void) =>
    resolve({ data: table === 'newsletter_runs' ? (runList ?? (runRow ? [runRow] : [])) : [], error: null });
  b.or = (filter: string) => {
    orFilter(filter);
    return b;
  };
  b.maybeSingle = async () => ({ data: table === 'newsletter_runs' ? runRow : null, error: null });
  return b;
}

vi.mock('@/app/actions/newsletterFeatureImage', () => ({
  loadFeatureImages: vi.fn(async () => ({ success: true, gallery: { options: [], picked: null, locked: null } })),
  pickFeatureImage: vi.fn(),
}));
vi.mock('@/lib/supabase/browser', () => ({
  createClient: () => ({ from: (table: string) => builder(table) }),
}));
vi.mock('@/hooks/useRealtimeSubscription', () => ({ useRealtimeSubscription: () => {} }));
const submitNewsletterGateDecision = vi.fn(
  async (..._args: unknown[]) => ({ success: true }) as { success?: boolean; error?: string },
);
const discardNewsletterRun = vi.fn(async (..._args: unknown[]) => ({ success: true }) as { success?: boolean; error?: string });
vi.mock('@/app/actions/newsletter', () => ({
  submitNewsletterGateDecision: (...args: unknown[]) => submitNewsletterGateDecision(...args),
  discardNewsletterRun: (...args: unknown[]) => discardNewsletterRun(...args),
}));
vi.mock('@platform/ui/ToastProvider', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));
vi.mock('@/components/company/MarkdownRecordDisplay', () => ({
  MarkdownRecordDisplay: ({ content }: { content: string }) => <div>{content}</div>,
}));

// jsdom has no <dialog> methods; Discard's confirm is a <dialog>.
if (!HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
}
if (!HTMLDialogElement.prototype.close) {
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
}

const { NewsletterRunProvider } = await import('./NewsletterRunProvider');
const { NewsletterReview } = await import('./NewsletterReview');
const { NewsletterInboxRow } = await import('./NewsletterInboxRow');

function renderPane() {
  return render(
    <NewsletterRunProvider>
      <NewsletterInboxRow href="/content?item=newsletter-review" selected />
      <NewsletterReview />
    </NewsletterRunProvider>,
  );
}

const base = {
  workflow_run_id: 'run-1',
  time_range: 'week',
  started_at: '2026-12-25T01:00:00Z',
  notes: null,
  pending_decision: null,
  publication_name: 'The Treasury Note',
  mailjet_handoff: true,
  gate_draft_markdown: null,
  shortlist: [],
};

const gate1 = {
  ...base,
  status: 'suspended_gate1',
  gate_message: 'Newsletter draft — story selection',
  shortlist: {
    recommended: ['b', 'a'],
    candidates: [
      { story_id: 'a', working_title: 'Licensing bill', angle: 'What it means', data_completeness: 8, needs_research: false },
      { story_id: 'b', working_title: 'Custody', angle: 'A regulated choice', data_completeness: 6, needs_research: true },
      { story_id: 'c', working_title: 'Spare story', angle: '', data_completeness: 5, needs_research: false },
    ],
  },
};

const gate2 = {
  ...base,
  status: 'suspended_gate2',
  gate_message: [
    'Newsletter ready for review',
    'Editorial scorecard:',
    'Story 1 "Licensing bill" — review unavailable ⚠️',
    'Story 2 "Custody" — 9/10',
    'Full draft attached. Reply:',
  ].join('\n'),
  gate_draft_markdown: '# The Treasury Note\n\n## From the team\n\nHello.\n\n## Licensing bill\n\nBody one.\n\n## Custody\n\nBody two.',
};

describe('NewsletterReview', () => {
  beforeEach(() => {
    orFilter.mockClear();
    submitNewsletterGateDecision.mockClear();
    discardNewsletterRun.mockClear();
    runRow = null;
    runList = null;
  });

  it('only asks for waiting runs started in the last two weeks', async () => {
    renderPane();
    await vi.waitFor(() => expect(orFilter).toHaveBeenCalled());

    const filter = orFilter.mock.calls[0][0] as string;
    const active = filter.match(/^and\(status\.in\.\(([^)]*)\),started_at\.gt\.([^)]+)\)/);
    expect(active?.[1]).toContain('suspended_gate2');
    const cutoff = Date.parse(active![2]);
    const fourteenDaysAgo = Date.now() - 14 * 24 * 60 * 60 * 1000;
    expect(Math.abs(cutoff - fourteenDaysAgo)).toBeLessThan(60_000);
  });

  it('pins the run to the inbox and lays out Rex’s picks, in his order, with the spares', async () => {
    runRow = gate1;
    renderPane();

    expect(await screen.findByText('Stories ready for you to pick')).toBeInTheDocument();
    const titles = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(titles).toEqual(['Custody', 'Licensing bill', 'Spares']);
    expect(screen.getByText('Spare story')).toBeInTheDocument();
    expect(screen.getByText('Needs research')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve 2 stories' })).toBeInTheDocument();
  });

  it('stops offering Approve once it is pressed, while the run moves on', async () => {
    runRow = gate1;
    renderPane();

    fireEvent.click(await screen.findByRole('button', { name: 'Approve 2 stories' }));

    expect(await screen.findAllByText('Stories approved. Drafting them now…')).not.toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Approve 2 stories' })).not.toBeInTheDocument();
    expect(submitNewsletterGateDecision).toHaveBeenCalledWith('run-1', { decision: 'approve' });
  });

  it('shows a decision already on its way after a reload, not the same buttons again', async () => {
    runRow = { ...gate2, pending_decision: { decision: 'publish' } };
    renderPane();

    expect(await screen.findAllByText('Saving the newsletter…')).not.toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Send to Mailjet as a draft' })).not.toBeInTheDocument();
  });

  it('shows the issue story by story, with scores, and redrafts the story asked about', async () => {
    runRow = gate2;
    renderPane();

    expect(await screen.findByText('Review unavailable')).toBeInTheDocument();
    expect(screen.getByText('9/10')).toBeInTheDocument();
    expect(screen.queryByText(/Reply/)).not.toBeInTheDocument();

    const ask = screen.getAllByRole('button', { name: 'Ask for a change' });
    expect(ask).toHaveLength(2);
    fireEvent.click(ask[1]!);
    fireEvent.change(screen.getByLabelText('What should change in this story?'), { target: { value: 'Shorter' } });
    fireEvent.click(screen.getByRole('button', { name: 'Redraft this story' }));

    await vi.waitFor(() =>
      expect(submitNewsletterGateDecision).toHaveBeenCalledWith('run-1', {
        decision: 'revise',
        storyNumber: 2,
        instruction: 'Shorter',
      }),
    );
  });

  it('says plainly when Charlie wrote no body for a story', async () => {
    runRow = {
      ...gate2,
      gate_message: 'Editorial scorecard:\nStory 1 "Licensing bill" — draft missing ⚠️',
      gate_draft_markdown: '## Licensing bill\n\nFurther reading: a link',
    };
    renderPane();

    expect(await screen.findByText('Draft missing')).toBeInTheDocument();
    expect(screen.getByText(/Charlie couldn.t write this story/)).toBeInTheDocument();
  });

  it('names Mailjet only when the run goes there', async () => {
    runRow = { ...gate2, mailjet_handoff: false };
    renderPane();

    expect(await screen.findByRole('button', { name: 'Save to the content pipeline' })).toBeInTheDocument();
  });

  it('says plainly when nothing is waiting', async () => {
    renderPane();
    expect(await screen.findByText(/No newsletter is waiting for you/)).toBeInTheDocument();
  });

  it('lists every open issue and switches between them', async () => {
    runList = [
      { ...gate1, workflow_run_id: 'run-new', started_at: '2026-12-25T10:17:00Z' },
      { ...gate2, workflow_run_id: 'run-old', started_at: '2026-12-25T04:55:00Z' },
    ];
    renderPane();

    expect(await screen.findByText('2 open issues', { exact: false })).toBeInTheDocument();
    const list = screen.getByRole('navigation', { name: 'Open issues' });
    expect(list.querySelector('[aria-current="true"]')?.textContent).toContain('Pick stories');
    fireEvent.click(screen.getByRole('button', { name: /Final review/ }));
    expect(await screen.findByText('Does this issue read right?')).toBeInTheDocument();
  });

  it('discards an issue only after its confirm', async () => {
    runRow = gate2;
    renderPane();

    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    expect(discardNewsletterRun).not.toHaveBeenCalled();
    expect(screen.getByText('Discard this issue?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Discard issue' }));
    await vi.waitFor(() => expect(discardNewsletterRun).toHaveBeenCalledWith('run-1'));
  });

  it('offers no Discard while a run is working', async () => {
    runRow = { ...gate1, status: 'running' };
    renderPane();

    expect(await screen.findByRole('heading', { name: 'Working on it' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Discard' })).not.toBeInTheDocument();
  });
});
