import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFakeSupabase, type FakeSupabaseClient } from '../../test/mocks/supabase.js';

// Shared fake client + resume spy, wired through the module mocks below.
const fakeSupabase: FakeSupabaseClient = createFakeSupabase();
const resumeSpy = vi.fn(async () => ({ status: 'completed' }));

vi.mock('@platform/db', () => ({
  createRealtimeClient: () => fakeSupabase,
}));
vi.mock('../workflows/startNewsletterRun.js', () => ({
  resumeNewsletterRun: resumeSpy,
  gateStepForStatus: (status: string) => (status === 'suspended_gate1' ? 'gate1' : 'gate2'),
}));

const handoffSpy = vi.fn(async () => 'created' as const);
const refreshSpy = vi.fn(async () => 'updated' as const);
vi.mock('../workflows/newsletter/mailjetHandoff.js', () => ({
  handOffToMailjet: handoffSpy,
  refreshMailjetDraft: refreshSpy,
}));

const { validateWebDecision, handleGateRow } = await import('./newsletterGateWeb.js');

describe('validateWebDecision', () => {
  it('accepts a gate-1 approve', () => {
    expect(validateWebDecision('suspended_gate1', { decision: 'approve' })).toEqual({
      decision: 'approve',
    });
  });

  it('accepts a gate-1 adjust with text', () => {
    expect(
      validateWebDecision('suspended_gate1', { decision: 'adjust', adjustment: 'more regulation' }),
    ).toEqual({ decision: 'adjust', adjustment: 'more regulation' });
  });

  it('rejects a gate-2 command at gate 1', () => {
    expect(validateWebDecision('suspended_gate1', { decision: 'publish' })).toBeNull();
  });

  it('accepts gate-2 publish / revise / hold', () => {
    expect(validateWebDecision('suspended_gate2', { decision: 'publish' })).toEqual({
      decision: 'publish',
    });
    expect(
      validateWebDecision('suspended_gate2', {
        decision: 'revise',
        storyNumber: 2,
        instruction: 'tighten it',
      }),
    ).toEqual({ decision: 'revise', storyNumber: 2, instruction: 'tighten it' });
    expect(
      validateWebDecision('suspended_gate2', { decision: 'edit', part: 'story', storyNumber: 1, title: 'T', body: 'B' }),
    ).toEqual({ decision: 'edit', part: 'story', storyNumber: 1, title: 'T', body: 'B' });
    expect(validateWebDecision('suspended_hold', { decision: 'hold' })).toEqual({
      decision: 'hold',
    });
  });

  it('returns null for a non-suspended status', () => {
    expect(validateWebDecision('running', { decision: 'approve' })).toBeNull();
  });
});

describe('handleGateRow', () => {
  beforeEach(() => {
    resumeSpy.mockClear();
    fakeSupabase.from.mockClear();
    fakeSupabase.__responses.clear();
    fakeSupabase.__builders.length = 0;
  });

  it('claims the decision and resumes the run', async () => {
    fakeSupabase.__setResponse('newsletter_runs', {
      data: [{ workflow_run_id: 'run-1' }],
      error: null,
    });

    await handleGateRow({
      workflow_run_id: 'run-1',
      status: 'suspended_gate1',
      pending_decision: { decision: 'approve' },
    });

    // Claim is a conditional clear of pending_decision.
    const builder = fakeSupabase.__buildersFor('newsletter_runs')[0];
    expect(builder?.update).toHaveBeenCalledWith({ pending_decision: null });
    expect(builder?.not).toHaveBeenCalledWith('pending_decision', 'is', null);
    expect(resumeSpy).toHaveBeenCalledWith({
      runId: 'run-1',
      resumeData: { decision: 'approve' },
      step: 'gate1',
    });
  });

  it('resumes a gate-2 publish against the gate2 step', async () => {
    fakeSupabase.__setResponse('newsletter_runs', {
      data: [{ workflow_run_id: 'run-1' }],
      error: null,
    });

    await handleGateRow({
      workflow_run_id: 'run-1',
      status: 'suspended_gate2',
      pending_decision: { decision: 'publish' },
    });

    expect(resumeSpy).toHaveBeenCalledWith({
      runId: 'run-1',
      resumeData: { decision: 'publish' },
      step: 'gate2',
    });
  });

  it('resumes a hold decision against the gate2 step', async () => {
    fakeSupabase.__setResponse('newsletter_runs', {
      data: [{ workflow_run_id: 'run-1' }],
      error: null,
    });

    await handleGateRow({
      workflow_run_id: 'run-1',
      status: 'suspended_hold',
      pending_decision: { decision: 'hold' },
    });

    expect(resumeSpy).toHaveBeenCalledWith({
      runId: 'run-1',
      resumeData: { decision: 'hold' },
      step: 'gate2',
    });
  });

  it('does not resume when the claim affects no row (already taken)', async () => {
    fakeSupabase.__setResponse('newsletter_runs', { data: [], error: null });

    await handleGateRow({
      workflow_run_id: 'run-1',
      status: 'suspended_gate2',
      pending_decision: { decision: 'publish' },
    });

    expect(resumeSpy).not.toHaveBeenCalled();
  });

  it('ignores rows with no pending decision without touching the db', async () => {
    await handleGateRow({
      workflow_run_id: 'run-1',
      status: 'suspended_gate1',
      pending_decision: null,
    });

    expect(fakeSupabase.from).not.toHaveBeenCalled();
    expect(resumeSpy).not.toHaveBeenCalled();
  });

  it('claims but does not resume an invalid decision', async () => {
    fakeSupabase.__setResponse('newsletter_runs', {
      data: [{ workflow_run_id: 'run-1' }],
      error: null,
    });

    await handleGateRow({
      workflow_run_id: 'run-1',
      status: 'suspended_gate1',
      pending_decision: { decision: 'publish' }, // gate-2 command at gate 1
    });

    expect(fakeSupabase.from).toHaveBeenCalledWith('newsletter_runs');
    expect(resumeSpy).not.toHaveBeenCalled();
  });
});

describe('handleGateRow: a Mailjet draft asked for from HQ', () => {
  beforeEach(() => {
    resumeSpy.mockClear();
    handoffSpy.mockClear();
    refreshSpy.mockClear();
    fakeSupabase.from.mockClear();
    fakeSupabase.__responses.clear();
    fakeSupabase.__builders.length = 0;
  });

  const completed = {
    workflow_run_id: 'run-1',
    status: 'completed',
    pending_decision: null,
    mailjet_draft_requested_at: '2026-12-26T06:20:00Z',
    mailjet_draft_id: null,
    content_item_id: 'item-1',
    requested_by_signal: null,
  };

  it('claims the request and runs the hand-off once', async () => {
    fakeSupabase.__setResponse('newsletter_runs', { data: [{ workflow_run_id: 'run-1' }], error: null });

    await handleGateRow(completed);

    const builder = fakeSupabase.__buildersFor('newsletter_runs')[0];
    expect(builder?.update).toHaveBeenCalledWith({ mailjet_draft_requested_at: null });
    expect(builder?.not).toHaveBeenCalledWith('mailjet_draft_requested_at', 'is', null);
    expect(handoffSpy).toHaveBeenCalledWith({ runId: 'run-1', contentItemId: 'item-1', signalNumber: null });
    expect(resumeSpy).not.toHaveBeenCalled();
  });

  it('does nothing when another handler already claimed it', async () => {
    fakeSupabase.__setResponse('newsletter_runs', { data: [], error: null });

    await handleGateRow(completed);

    expect(handoffSpy).not.toHaveBeenCalled();
  });

  it('updates the draft it has instead of making a second one', async () => {
    fakeSupabase.__setResponse('newsletter_runs', { data: [{ workflow_run_id: 'run-1' }], error: null });

    await handleGateRow({ ...completed, mailjet_draft_id: '42' });

    expect(handoffSpy).not.toHaveBeenCalled();
    expect(refreshSpy).toHaveBeenCalledWith({ runId: 'run-1', contentItemId: 'item-1' });
  });

  it('ignores a completed run with no request', async () => {
    await handleGateRow({ ...completed, mailjet_draft_requested_at: null });

    expect(fakeSupabase.from).not.toHaveBeenCalled();
    expect(handoffSpy).not.toHaveBeenCalled();
  });
});
