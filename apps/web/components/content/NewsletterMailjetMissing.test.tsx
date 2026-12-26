import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const requestMailjetDraft = vi.fn(async () => ({ success: true }));
vi.mock('@/app/actions/newsletterMailjet', () => ({ requestMailjetDraft }));
vi.mock('@platform/ui/ToastProvider', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));

const { NewsletterMailjetMissing } = await import('./NewsletterMailjetMissing');

const run = {
  workflow_run_id: 'run-1',
  status: 'completed',
  time_range: 'week',
  started_at: '2026-12-26T01:00:00Z',
  gate_message: null,
  gate_draft_markdown: null,
  notes: null,
  pending_decision: null,
  shortlist: null,
  publication_name: 'The Treasury Note',
  mailjet_handoff: true,
  mailjet_draft_id: null,
  mailjet_draft_requested_at: null,
  mailjet_handoff_error: 'The agents service is missing these Mailjet settings: MAILJET_LIST_ID.',
  mailjet_test_sent_at: null,
  mailjet_test_recipients: null,
  mailjet_scheduled_for: null,
  mailjet_sent_at: null,
  mailjet_recipient_count: null,
};

const Steps = ({ step }: { step: number }) => <ol aria-label={`Step ${step}`} />;

beforeEach(() => requestMailjetDraft.mockClear());

describe('NewsletterMailjetMissing', () => {
  it('says why the draft is missing and makes it on a press', async () => {
    render(<NewsletterMailjetMissing run={run} edition="The Treasury Note · 26 Dec" Steps={Steps} />);
    expect(screen.getByRole('heading', { name: 'Not in Mailjet yet' })).toBeTruthy();
    expect(screen.getByText(/MAILJET_LIST_ID/)).toBeTruthy();
    expect(screen.getByText(/Nothing goes to subscribers/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Make Mailjet draft' }));

    await waitFor(() => expect(requestMailjetDraft).toHaveBeenCalledWith('run-1'));
    expect(await screen.findByRole('heading', { name: 'Making the Mailjet draft' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Make Mailjet draft' })).toBeNull();
  });

  it('shows the draft being made while a request is waiting', () => {
    render(
      <NewsletterMailjetMissing
        run={{ ...run, mailjet_draft_requested_at: '2026-12-26T06:20:00Z', mailjet_handoff_error: null }}
        edition="The Treasury Note · 26 Dec"
        Steps={Steps}
      />,
    );
    expect(screen.getByRole('status').textContent).toMatch(/Making the draft campaign/);
  });
});
