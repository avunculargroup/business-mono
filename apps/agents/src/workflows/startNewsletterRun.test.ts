import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFakeSupabase, type FakeSupabaseClient } from '../../test/mocks/supabase.js';

// startNewsletterRun imports @platform/db and @platform/signal at module load;
// mock both so the unit under test can be imported in isolation. mastra/index is
// loaded lazily inside the resume path — mock it so resumeNewsletterRun can be
// exercised against a fake workflow snapshot without a real runtime.
const fakeSupabase: FakeSupabaseClient = createFakeSupabase();
const sendMessage = vi.fn();
const getWorkflowRunById = vi.fn();
const resume = vi.fn();
const createRun = vi.fn(async () => ({ resume }));

vi.mock('@platform/db', () => ({ get supabase() { return fakeSupabase; } }));
// `class` rather than an arrow implementation: the module under test calls
// `new SignalClient(...)`, and Vitest 4 constructs mocks invoked with `new`,
// which throws for arrow functions.
vi.mock('@platform/signal', () => ({
  SignalClient: class {
    sendMessage = sendMessage;
  },
}));
// The gate email is best-effort and has its own tests; here we only check it is
// sent at each step, so stub it rather than drive the Fastmail transport.
const sendGateEmail = vi.fn(async (_args: unknown) => undefined);
vi.mock('./newsletter/gateEmail.js', () => ({
  sendGateEmail: (args: unknown) => sendGateEmail(args),
}));
// The Mailjet hand-off has its own tests; here we only check it follows a save.
const handOffToMailjet = vi.fn(async (_args: unknown) => 'skipped');
vi.mock('./newsletter/mailjetHandoff.js', () => ({
  handOffToMailjet: (args: unknown) => handOffToMailjet(args),
}));
vi.mock('../mastra/index.js', () => ({
  mastra: { getWorkflow: () => ({ getWorkflowRunById, createRun }) },
}));

const { notifySignal, resumeNewsletterRun, extractSuspendPayload, handleRunResult } = await import(
  './startNewsletterRun.js'
);

describe('extractSuspendPayload', () => {
  it('keys the gate off the suspended step id, not a payload.gate field', () => {
    // The reported failure mode: the runtime surfaces an empty top-level
    // suspendPayload, so the gate must come from the suspended path. A gate-1
    // suspend must read as gate 1 (it previously defaulted to gate 2).
    const payload = extractSuspendPayload({
      status: 'suspended',
      suspendPayload: {},
      suspended: [['gate1']],
      steps: { gate1: { suspendPayload: { message: 'pick stories' } } },
    });
    expect(payload).toEqual({
      gate: 'gate1',
      message: 'pick stories',
      newsletterMarkdown: undefined,
      held: undefined,
    });
  });

  it('carries the gate-2 message, markdown and hold flag through', () => {
    const payload = extractSuspendPayload({
      status: 'suspended',
      suspendPayload: {},
      suspended: [['gate2']],
      steps: {
        gate2: { suspendPayload: { message: 'final draft', newsletterMarkdown: '# md', held: true } },
      },
    });
    expect(payload).toEqual({
      gate: 'gate2',
      message: 'final draft',
      newsletterMarkdown: '# md',
      held: true,
    });
  });

  it('falls back to the top-level payload when the step record is empty', () => {
    const payload = extractSuspendPayload({
      status: 'suspended',
      suspendPayload: { message: 'from top', newsletterMarkdown: '# top' },
      suspended: [['gate2']],
      steps: { gate2: { suspendPayload: {} } },
    });
    expect(payload).toMatchObject({ gate: 'gate2', message: 'from top', newsletterMarkdown: '# top' });
  });

  it('returns null when nothing is suspended at a gate', () => {
    expect(
      extractSuspendPayload({ status: 'success', suspended: [], steps: {} }),
    ).toBeNull();
  });
});

describe('notifySignal', () => {
  beforeEach(() => {
    sendMessage.mockReset();
  });

  it('forwards the params to SignalClient.sendMessage', async () => {
    sendMessage.mockResolvedValueOnce({ timestamp: 1 });
    await notifySignal({ recipients: ['+15551234567'], message: 'hi' });
    expect(sendMessage).toHaveBeenCalledWith({ recipients: ['+15551234567'], message: 'hi' });
  });

  it('swallows a send failure so a bad recipient never aborts run handling', async () => {
    sendMessage.mockRejectedValueOnce(
      new Error('signal-cli API error 400: User +61390226516 is not registered.'),
    );
    // Must resolve, not reject — the gate notification is best-effort.
    await expect(
      notifySignal({ recipients: ['+61390226516'], message: 'gate prompt' }),
    ).resolves.toBeUndefined();
  });
});

describe('handleRunResult — no stories', () => {
  beforeEach(() => {
    fakeSupabase.from.mockClear();
    fakeSupabase.__responses.clear();
    fakeSupabase.__builders.length = 0;
    sendMessage.mockReset();
  });

  const noStoriesResult = {
    status: 'bailed',
    result: {
      noStories: true as const,
      reason: 'Newsletter — no stories to run\n\nI found nothing relevant.',
      timeRange: 'fortnight',
      candidatesFound: 0,
    },
  };

  it('marks the run no_stories and records the diagnostic reason', async () => {
    await handleRunResult({ runId: 'run-9', result: noStoriesResult, signalNumber: null });

    const update = fakeSupabase
      .__buildersFor('newsletter_runs')
      .filter((b) => b.update.mock.calls.length > 0)
      .at(-1);
    expect(update?.update).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'no_stories',
        notes: noStoriesResult.result.reason,
        gate_message: noStoriesResult.result.reason,
        gate_draft_markdown: null,
        pending_decision: null,
      }),
    );
  });

  it('emails the reason too, even when no Signal number is known', async () => {
    sendGateEmail.mockClear();
    await handleRunResult({ runId: 'run-9', result: noStoriesResult, signalNumber: null });
    expect(sendGateEmail).toHaveBeenCalledWith({
      runId: 'run-9',
      signalNumber: null,
      kind: 'no_stories',
      message: noStoriesResult.result.reason,
    });
  });

  it('sends the reason to Signal when an approver number is known', async () => {
    sendMessage.mockResolvedValueOnce({ timestamp: 1 });
    await handleRunResult({
      runId: 'run-9',
      result: noStoriesResult,
      signalNumber: '+15551234567',
    });
    expect(sendMessage).toHaveBeenCalledWith({
      recipients: ['+15551234567'],
      message: noStoriesResult.result.reason,
    });
  });
});

describe('handleRunResult — failed', () => {
  beforeEach(() => {
    fakeSupabase.from.mockClear();
    fakeSupabase.__responses.clear();
    fakeSupabase.__builders.length = 0;
    sendMessage.mockReset();
  });

  function lastUpdate() {
    return fakeSupabase
      .__buildersFor('newsletter_runs')
      .filter((b) => b.update.mock.calls.length > 0)
      .at(-1);
  }

  it('records a provider-limit-specific note and message for a key-limit error', async () => {
    sendMessage.mockResolvedValueOnce({ timestamp: 1 });
    const result = {
      status: 'failed',
      error: { statusCode: 403, message: 'Key limit exceeded (total limit)' },
    };
    await handleRunResult({ runId: 'run-7', result, signalNumber: '+15551234567' });

    expect(lastUpdate()?.update).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'failed',
        notes: "AI provider usage limit reached — the newsletter couldn't be generated.",
        pending_decision: null,
      }),
    );
    expect(sendMessage).toHaveBeenCalledWith({
      recipients: ['+15551234567'],
      message: expect.stringContaining('usage limit'),
    });
  });

  it('falls back to the generic note/message for any other failure', async () => {
    const result = { status: 'failed', error: new Error('something broke') };
    await handleRunResult({ runId: 'run-8', result, signalNumber: null });

    expect(lastUpdate()?.update).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'failed', notes: 'Error: something broke' }),
    );
  });

  it('keeps the message of an error that arrives as a plain object', async () => {
    const result = {
      status: 'failed',
      error: { name: 'Error', message: 'News vector search failed: canceling statement due to statement timeout' },
    };
    await handleRunResult({ runId: 'run-9', result, signalNumber: null });

    expect(lastUpdate()?.update).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'failed',
        notes: 'News vector search failed: canceling statement due to statement timeout',
      }),
    );
  });
});

describe('resumeNewsletterRun', () => {
  beforeEach(() => {
    fakeSupabase.from.mockClear();
    fakeSupabase.__responses.clear();
    fakeSupabase.__builders.length = 0;
    getWorkflowRunById.mockReset();
    createRun.mockClear();
    resume.mockReset();
    sendMessage.mockReset();
    // requested_by_signal lookup + every newsletter_runs read/write share this.
    fakeSupabase.__setResponse('newsletter_runs', {
      data: { requested_by_signal: null },
      error: null,
    });
  });

  it('resumes when the snapshot gate matches the requested step', async () => {
    getWorkflowRunById.mockResolvedValueOnce({ steps: { gate1: { status: 'suspended' } } });
    resume.mockResolvedValueOnce({
      status: 'suspended',
      suspendPayload: { gate: 'gate2', message: 'final draft', newsletterMarkdown: '# md' },
    });

    const out = await resumeNewsletterRun({
      runId: 'run-1',
      resumeData: { decision: 'approve' },
      step: 'gate1',
    });

    expect(resume).toHaveBeenCalledWith({ step: 'gate1', resumeData: { decision: 'approve' } });
    expect(out.status).toBe('suspended');
  });

  it('marks the run as running before resuming, so the answered gate stops showing', async () => {
    getWorkflowRunById.mockResolvedValueOnce({ steps: { gate1: { status: 'suspended' } } });
    let statusWhenResumed: unknown;
    resume.mockImplementationOnce(async () => {
      statusWhenResumed = fakeSupabase
        .__buildersFor('newsletter_runs')
        .flatMap((b) => b.update.mock.calls.map((c) => c[0]))
        .at(-1);
      return { status: 'suspended', suspendPayload: { gate: 'gate2', message: 'm', newsletterMarkdown: '# md' } };
    });

    await resumeNewsletterRun({ runId: 'run-1', resumeData: { decision: 'approve' }, step: 'gate1' });

    expect(statusWhenResumed).toEqual({ status: 'running' });
  });

  it('puts the gate back when resuming throws, so the decision can be made again', async () => {
    fakeSupabase.__setResponse('newsletter_runs', {
      data: { requested_by_signal: null, status: 'suspended_gate1' },
      error: null,
    });
    getWorkflowRunById.mockResolvedValueOnce({ steps: { gate1: { status: 'suspended' } } });
    resume.mockRejectedValueOnce(new Error('storage down'));

    await expect(
      resumeNewsletterRun({ runId: 'run-1', resumeData: { decision: 'approve' }, step: 'gate1' }),
    ).rejects.toThrow('storage down');

    const lastUpdate = fakeSupabase
      .__buildersFor('newsletter_runs')
      .filter((b) => b.update.mock.calls.length > 0)
      .at(-1);
    expect(lastUpdate?.update).toHaveBeenCalledWith({ status: 'suspended_gate1' });
  });

  it('reconciles instead of resuming when the row drifted past the snapshot', async () => {
    // The reported bug: row says gate 2 (publish offered) but the workflow is
    // really still suspended at gate 1. Resuming gate2 would throw and wedge it.
    getWorkflowRunById.mockResolvedValueOnce({
      steps: { gate1: { status: 'suspended' }, gate2: { status: 'pending' } },
    });

    const out = await resumeNewsletterRun({
      runId: 'run-1',
      resumeData: { decision: 'publish' },
      step: 'gate2',
    });

    expect(resume).not.toHaveBeenCalled();
    expect(out.status).toBe('reconciled_gate1');
    // The drifted row is re-synced back to gate 1 with the stale draft cleared.
    const lastUpdate = fakeSupabase
      .__buildersFor('newsletter_runs')
      .filter((b) => b.update.mock.calls.length > 0)
      .at(-1);
    expect(lastUpdate?.update).toHaveBeenCalledWith({
      status: 'suspended_gate1',
      gate_message: null,
      gate_draft_markdown: null,
      pending_decision: null,
    });
  });

  it('leaves a run alone that is still advancing from an earlier resume', async () => {
    getWorkflowRunById.mockResolvedValueOnce({ status: 'running', steps: {} });

    const out = await resumeNewsletterRun({
      runId: 'run-1',
      resumeData: { decision: 'publish' },
      step: 'gate2',
    });

    expect(resume).not.toHaveBeenCalled();
    expect(out.status).toBe('not_suspended');
  });

  it.each([
    ['the snapshot is gone', null],
    ['the run already ended', { status: 'failed', steps: {} }],
  ])('closes the row when %s, so the review panel cannot get stuck', async (_label, snapshot) => {
    getWorkflowRunById.mockResolvedValueOnce(snapshot);

    const out = await resumeNewsletterRun({
      runId: 'run-1',
      resumeData: { decision: 'publish' },
      step: 'gate2',
    });

    expect(resume).not.toHaveBeenCalled();
    expect(out.status).toBe('unresumable');
    const lastUpdate = fakeSupabase
      .__buildersFor('newsletter_runs')
      .filter((b) => b.update.mock.calls.length > 0)
      .at(-1);
    expect(lastUpdate?.update).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'failed', pending_decision: null }),
    );
  });
});

describe('handleRunResult — gate emails', () => {
  beforeEach(() => {
    fakeSupabase.from.mockClear();
    fakeSupabase.__responses.clear();
    fakeSupabase.__builders.length = 0;
    sendMessage.mockReset();
    sendGateEmail.mockClear();
  });

  it('emails the story picks at gate 1', async () => {
    await handleRunResult({
      runId: 'run-5',
      result: {
        status: 'suspended',
        suspended: [['gate1']],
        steps: { gate1: { suspendPayload: { message: 'pick stories' } } },
      },
      signalNumber: '+15551234567',
    });
    expect(sendGateEmail).toHaveBeenCalledWith({
      runId: 'run-5',
      signalNumber: '+15551234567',
      kind: 'topics',
      message: 'pick stories',
      draftMarkdown: undefined,
    });
  });

  it('saves the gate-1 shortlist on the run for the review pane', async () => {
    const shortlist = {
      recommended: ['s1'],
      candidates: [
        { story_id: 's1', working_title: 'One', angle: 'a', data_completeness: 7, needs_research: false },
      ],
    };
    await handleRunResult({
      runId: 'run-5',
      result: {
        status: 'suspended',
        suspended: [['gate1']],
        steps: { gate1: { suspendPayload: { message: 'pick stories', shortlist } } },
      },
      signalNumber: null,
    });
    const update = fakeSupabase
      .__buildersFor('newsletter_runs')
      .flatMap((b) => b.update.mock.calls.map((c) => c[0]))
      .at(-1);
    expect(update).toEqual(expect.objectContaining({ status: 'suspended_gate1', shortlist }));
  });

  it('emails the draft at gate 2, and marks a hold as one', async () => {
    await handleRunResult({
      runId: 'run-6',
      result: {
        status: 'suspended',
        suspended: [['gate2']],
        steps: { gate2: { suspendPayload: { message: 'final draft', newsletterMarkdown: '# md' } } },
      },
      signalNumber: null,
    });
    await handleRunResult({
      runId: 'run-6',
      result: {
        status: 'suspended',
        suspended: [['gate2']],
        steps: { gate2: { suspendPayload: { message: 'on hold', newsletterMarkdown: '# md', held: true } } },
      },
      signalNumber: null,
    });
    expect(sendGateEmail).toHaveBeenNthCalledWith(1, expect.objectContaining({ kind: 'draft', draftMarkdown: '# md' }));
    expect(sendGateEmail).toHaveBeenNthCalledWith(2, expect.objectContaining({ kind: 'held' }));
  });

  it('emails a failed run', async () => {
    await handleRunResult({
      runId: 'run-7',
      result: { status: 'failed', error: new Error('boom') },
      signalNumber: null,
    });
    expect(sendGateEmail).toHaveBeenCalledWith(expect.objectContaining({ kind: 'failed', runId: 'run-7' }));
  });

  it('emails the saved issue, then hands it to Mailjet', async () => {
    handOffToMailjet.mockClear();
    await handleRunResult({
      runId: 'run-8',
      result: {
        status: 'success',
        result: {
          contentItemId: 'ci-1',
          title: 'The Treasury Note — 5 January 2027',
          storyCount: 5,
          totalWordCount: 800,
          editorialScores: {},
        },
      },
      signalNumber: '+15551234567',
    });
    expect(sendGateEmail).toHaveBeenCalledWith(expect.objectContaining({ kind: 'saved', runId: 'run-8' }));
    expect(handOffToMailjet).toHaveBeenCalledWith({
      runId: 'run-8',
      contentItemId: 'ci-1',
      signalNumber: '+15551234567',
    });
  });
});
