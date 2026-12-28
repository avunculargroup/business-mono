import { describe, it, expect, vi } from 'vitest';
import { createFakeSupabase } from '../../../test/mocks/supabase.js';

vi.mock('@platform/db', () => ({ supabase: {} }));
vi.mock('../../lib/sendNewsDigest.js', () => ({
  deliverTeamEmail: vi.fn(),
  loadCompanyFooter: vi.fn(),
}));

const { handOffToMailjet, refreshMailjetDraft } = await import('./mailjetHandoff.js');
const { UNSUBSCRIBE_URL } = await import('./subscriberEmail.js');

const config = {
  apiKey: 'pub',
  secretKey: 'sec',
  listId: 42,
  senderEmail: 'news@btreasury.com.au',
  locale: 'en_US',
};

function setup(run: Record<string, unknown> | null, opts: { configured?: boolean; draftFails?: boolean } = {}) {
  const db = createFakeSupabase();
  db.__setResponses('newsletter_runs', [{ data: run, error: null }]);
  db.__setResponse('content_items', {
    data: { title: 'The Treasury Note — 5 January 2027', body: '# T\n*d*\n\n## From the team\n\nHello.\n\n*tag*' },
    error: null,
  });
  db.__setResponse('compliance_documents', { data: null, error: null });
  const createDraft = vi.fn(async () => {
    if (opts.draftFails) throw new Error('Sender is not validated');
    return { id: 987 };
  });
  const updateDraft = vi.fn(async () => {
    if (opts.draftFails) throw new Error('The campaign is scheduled, so its content was left as it is.');
  });
  const notify = vi.fn(async (_args: unknown) => undefined);
  const deps = {
    db,
    config: () => (opts.configured === false ? null : config),
    missing: () => ['MAILJET_API_KEY', 'MAILJET_SECRET_KEY', 'MAILJET_LIST_ID'],
    createDraft,
    updateDraft,
    syncTokens: vi.fn(async () => 2),
    company: async () => ({ name: 'Bitcoin Treasury Solutions', abn: '82 683 088 173' }),
    notify,
    blockHeight: async () => 929412,
  };
  return { db, deps, createDraft, updateDraft, notify };
}

const args = { runId: 'run-1', contentItemId: 'ci-1', signalNumber: '+15551234567' };
const optedIn = { mailjet_handoff: true, publication_name: 'The Treasury Note', tagline: 'Bitcoin for Australian balance sheets' };

describe('handOffToMailjet', () => {
  it('does nothing for a run that did not opt in', async () => {
    const { deps, createDraft, notify } = setup({ mailjet_handoff: false });
    await expect(handOffToMailjet(args, deps as never)).resolves.toBe('skipped');
    expect(createDraft).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it('does nothing twice for the same run', async () => {
    const { deps, createDraft } = setup({ ...optedIn, mailjet_draft_id: '987' });
    await expect(handOffToMailjet(args, deps as never)).resolves.toBe('skipped');
    expect(createDraft).not.toHaveBeenCalled();
  });

  it('emails which settings are missing when Mailjet is not set up', async () => {
    const { deps, createDraft, notify } = setup(optedIn, { configured: false });
    await expect(handOffToMailjet(args, deps as never)).resolves.toBe('not_set_up');
    expect(createDraft).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'mailjet_not_set_up', message: expect.stringContaining('MAILJET_API_KEY') }),
    );
  });

  it('records why no draft was made, so HQ can offer to try again', async () => {
    const { db, deps } = setup(optedIn, { configured: false });
    await handOffToMailjet(args, deps as never);
    const calls = db.__buildersFor('newsletter_runs').flatMap((b) => b.update.mock.calls.map((c) => c[0]));
    expect(calls).toContainEqual({
      mailjet_handoff_error: expect.stringContaining('MAILJET_LIST_ID'),
    });
  });

  it('makes the draft from the saved issue, records it and emails the director', async () => {
    const { db, deps, createDraft, notify } = setup(optedIn);
    await expect(handOffToMailjet(args, deps as never)).resolves.toBe('created');

    expect(createDraft).toHaveBeenCalledTimes(1);
    expect(deps.syncTokens).toHaveBeenCalledWith(config);
    const [, draft] = createDraft.mock.calls[0] as unknown as [
      unknown,
      { subject: string; senderName: string; html: string; text: string },
    ];
    expect(draft.subject).toBe('The Treasury Note — 5 January 2027');
    // Readers know the sender as BTS; the issue keeps its own name in the masthead.
    expect(draft.senderName).toBe('Bitcoin Treasury Solutions');
    expect(draft.html).toContain(UNSUBSCRIBE_URL);
    expect(draft.html).toContain('Bitcoin for Australian balance sheets');
    // The block height at the time the draft is made, beside the date.
    expect(draft.html).toContain('Block 929,412 · 5 January 2027');

    const update = db.__buildersFor('newsletter_runs').find((b) => b.update.mock.calls.length > 0);
    expect(update?.update).toHaveBeenCalledWith(
      expect.objectContaining({ mailjet_draft_id: '987', mailjet_handoff_error: null }),
    );
    const activity = db.__buildersFor('agent_activity')[0];
    expect(activity?.insert).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'newsletter_mailjet_draft', status: 'auto', entity_id: 'ci-1' }),
    );
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'mailjet_ready',
        signalNumber: '+15551234567',
        buttonHref: 'https://app.mailjet.com/',
        message: expect.stringContaining('nothing has gone to readers'),
      }),
    );
  });

  it('never throws, and says what went wrong', async () => {
    const { deps, notify } = setup(optedIn, { draftFails: true });
    await expect(handOffToMailjet(args, deps as never)).resolves.toBe('failed');
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'mailjet_failed', message: expect.stringContaining('Sender is not validated') }),
    );
  });

  it('records a Mailjet refusal on the run', async () => {
    const { db, deps } = setup(optedIn, { draftFails: true });
    await handOffToMailjet(args, deps as never);
    const calls = db.__buildersFor('newsletter_runs').flatMap((b) => b.update.mock.calls.map((c) => c[0]));
    expect(calls).toContainEqual({ mailjet_handoff_error: expect.stringContaining('Sender is not validated') });
  });
});

describe('refreshMailjetDraft', () => {
  const withDraft = { ...optedIn, mailjet_draft_id: '987' };

  it('re-renders the issue into the draft it has, and emails nobody', async () => {
    const { db, deps, createDraft, updateDraft, notify } = setup(withDraft);
    await expect(refreshMailjetDraft({ runId: 'run-1', contentItemId: 'ci-1' }, deps as never)).resolves.toBe('updated');
    expect(createDraft).not.toHaveBeenCalled();
    expect(updateDraft).toHaveBeenCalledWith(config, '987', {
      html: expect.stringContaining('Bitcoin for Australian balance sheets'),
      text: expect.any(String),
      senderName: 'Bitcoin Treasury Solutions',
      subject: 'The Treasury Note — 5 January 2027',
      title: 'The Treasury Note — 5 January 2027',
    });
    expect(notify).not.toHaveBeenCalled();
    const calls = db.__buildersFor('newsletter_runs').flatMap((b) => b.update.mock.calls.map((c) => c[0]));
    expect(calls).toContainEqual({ mailjet_handed_off_at: expect.any(String), mailjet_handoff_error: null });
  });

  it('does nothing for a run with no draft', async () => {
    const { deps, updateDraft } = setup(optedIn);
    await expect(refreshMailjetDraft({ runId: 'run-1', contentItemId: 'ci-1' }, deps as never)).resolves.toBe('skipped');
    expect(updateDraft).not.toHaveBeenCalled();
  });

  it('records why the draft was left as it is', async () => {
    const { db, deps } = setup(withDraft, { draftFails: true });
    await expect(refreshMailjetDraft({ runId: 'run-1', contentItemId: 'ci-1' }, deps as never)).resolves.toBe('failed');
    const calls = db.__buildersFor('newsletter_runs').flatMap((b) => b.update.mock.calls.map((c) => c[0]));
    expect(calls).toContainEqual({ mailjet_handoff_error: expect.stringContaining('scheduled') });
  });
});
