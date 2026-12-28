import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const actions = {
  loadMailjetCampaign: vi.fn(),
  sendMailjetTest: vi.fn(async () => ({ success: true, emails: ['chris@example.com'] })),
  scheduleMailjetCampaign: vi.fn(async () => ({ success: true, at: '2026-12-28T20:00:00.000Z' })),
  cancelMailjetSchedule: vi.fn(async () => ({ success: true })),
  sendMailjetCampaign: vi.fn(async () => ({ success: true })),
  requestMailjetDraftUpdate: vi.fn(async () => ({ success: true })),
};
vi.mock('@/app/actions/newsletterFeatureImage', () => ({
  loadFeatureImages: vi.fn(async () => ({ success: true, gallery: { options: [], picked: null, locked: null } })),
  pickFeatureImage: vi.fn(),
}));
vi.mock('@/app/actions/newsletterMailjet', () => actions);
vi.mock('@platform/ui/ToastProvider', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));

const { NewsletterMailjet } = await import('./NewsletterMailjet');

const run = {
  workflow_run_id: 'run-1',
  status: 'completed',
  time_range: 'week',
  started_at: '2026-12-25T01:00:00Z',
  gate_message: null,
  gate_draft_markdown: null,
  notes: null,
  pending_decision: null,
  shortlist: null,
  publication_name: 'The Treasury Note',
  mailjet_handoff: true,
  mailjet_draft_id: '42',
  mailjet_test_sent_at: null,
  mailjet_test_recipients: null,
  mailjet_scheduled_for: null,
  mailjet_sent_at: null,
  mailjet_recipient_count: null,
};

const campaign = (state: string, extra: Record<string, unknown> = {}) => ({
  success: true,
  signedInEmail: 'chris@example.com',
  campaign: {
    state,
    subject: 'The Treasury Note — 29 December 2026',
    senderName: 'The Treasury Note',
    senderEmail: 'news@btreasury.com.au',
    listId: 7,
    listName: 'The Treasury Note',
    recipients: 128,
    scheduledFor: null,
    ...extra,
  },
});

const Steps = ({ step }: { step: number }) => <ol aria-label={`Step ${step}`} />;
const renderStep = () => render(<NewsletterMailjet run={run} edition="The Treasury Note · Weekly · 25 Dec" Steps={Steps} />);

beforeEach(() => {
  for (const fn of Object.values(actions)) fn.mockClear();
  // jsdom has no <dialog> methods; the confirm is a <dialog>.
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
});

describe('NewsletterMailjet', () => {
  it('shows who it goes to and fills the test with your own address', async () => {
    actions.loadMailjetCampaign.mockResolvedValue(campaign('draft'));
    renderStep();
    expect(await screen.findByText('Ready to send')).toBeTruthy();
    expect(screen.getByText((_, el) => el?.tagName === 'DD' && el.textContent === 'The Treasury Note · 128 subscribers')).toBeTruthy();
    expect((screen.getByLabelText('Send a test') as HTMLInputElement).value).toBe('chris@example.com');
  });

  it('sends the test only to the typed address', async () => {
    actions.loadMailjetCampaign.mockResolvedValue(campaign('draft'));
    renderStep();
    await screen.findByText('Ready to send');
    fireEvent.change(screen.getByLabelText('Send a test'), { target: { value: 'carri@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send test' }));
    await waitFor(() => expect(actions.sendMailjetTest).toHaveBeenCalledWith('run-1', 'carri@example.com'));
    expect(actions.sendMailjetCampaign).not.toHaveBeenCalled();
  });

  it('sends only after the confirm that names the list size', async () => {
    actions.loadMailjetCampaign.mockResolvedValue(campaign('draft'));
    renderStep();
    await screen.findByText('Ready to send');
    fireEvent.click(screen.getByRole('button', { name: 'Send now' }));
    expect(actions.sendMailjetCampaign).not.toHaveBeenCalled();
    expect(screen.getByText('Send to 128 subscribers now?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Send to 128 subscribers' }));
    await waitFor(() => expect(actions.sendMailjetCampaign).toHaveBeenCalledWith('run-1', 128));
  });

  it('schedules only after its confirm', async () => {
    actions.loadMailjetCampaign.mockResolvedValue(campaign('draft'));
    renderStep();
    await screen.findByText('Ready to send');
    fireEvent.click(screen.getByRole('button', { name: 'Schedule' }));
    fireEvent.change(screen.getByLabelText('When should it go? (Melbourne time)'), { target: { value: '2026-12-29T07:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Schedule' }));
    expect(actions.scheduleMailjetCampaign).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Schedule for 128 subscribers' }));
    await waitFor(() => expect(actions.scheduleMailjetCampaign).toHaveBeenCalledWith('run-1', '2026-12-29T07:00', 128));
  });

  it('offers only a cancel once it is scheduled', async () => {
    actions.loadMailjetCampaign.mockResolvedValue(campaign('scheduled', { scheduledFor: '2026-12-28T20:00:00Z' }));
    renderStep();
    expect(await screen.findByText(/^Scheduled for/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send now' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel schedule' }));
    await waitFor(() => expect(actions.cancelMailjetSchedule).toHaveBeenCalledWith('run-1'));
  });

  it('offers nothing to press once it is sent', async () => {
    actions.loadMailjetCampaign.mockResolvedValue(campaign('sent'));
    renderStep();
    expect(await screen.findByText('Sent to 128 subscribers')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('says why when Mailjet can not be read', async () => {
    actions.loadMailjetCampaign.mockResolvedValue({ error: "HQ isn't connected to Mailjet yet." });
    renderStep();
    expect(await screen.findByText("HQ isn't connected to Mailjet yet.")).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('offers to update a draft with the latest design, and shows it updating', async () => {
    actions.loadMailjetCampaign.mockResolvedValue(campaign('draft'));
    renderStep();
    fireEvent.click(await screen.findByRole('button', { name: 'Update with the latest design' }));
    await waitFor(() => expect(actions.requestMailjetDraftUpdate).toHaveBeenCalledWith('run-1'));
    expect(await screen.findByText(/Updating the draft in Mailjet/)).toBeTruthy();
  });

  it('offers no update once the campaign is scheduled', async () => {
    actions.loadMailjetCampaign.mockResolvedValue(campaign('scheduled', { scheduledFor: '2026-12-28T20:00:00Z' }));
    renderStep();
    await screen.findByRole('button', { name: 'Cancel schedule' });
    expect(screen.queryByRole('button', { name: 'Update with the latest design' })).toBeNull();
  });
});
