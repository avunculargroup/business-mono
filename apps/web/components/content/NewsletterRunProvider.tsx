'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/browser';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';

// The newsletter runs worth showing on /content, newest first, read once for
// the whole inbox so its pinned row and the review pane agree. The newest is
// shown unless the director picks another from the list of open issues. One subscription only:
// the browser client shares a channel per table, so two components each
// subscribing to newsletter_runs would share one and the first to unmount
// would close it for both.

export const ACTIVE_STATUSES = ['running', 'suspended_gate1', 'suspended_gate2', 'suspended_hold'];
// Terminal states worth surfacing briefly so a director sees what happened.
export const NOTICE_STATUSES = ['failed', 'no_stories'];
const NOTICE_WINDOW_MS = 24 * 60 * 60 * 1000;
// A run still "waiting for review" after this long is almost certainly wedged
// (the July 2026 run sat here for three months). Stop it owning the page.
const ACTIVE_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

export const GATE_STATUSES = ['suspended_gate1', 'suspended_gate2', 'suspended_hold'];

export interface NewsletterRun {
  workflow_run_id: string;
  status: string;
  time_range: string;
  started_at: string;
  gate_message: string | null;
  gate_draft_markdown: string | null;
  notes: string | null;
  pending_decision: unknown;
  shortlist: unknown;
  publication_name: string | null;
  mailjet_handoff: boolean | null;
  mailjet_draft_id: string | null;
  mailjet_draft_requested_at?: string | null;
  mailjet_handed_off_at?: string | null;
  mailjet_handoff_error?: string | null;
  mailjet_test_sent_at: string | null;
  mailjet_test_recipients: string[] | null;
  mailjet_scheduled_for: string | null;
  mailjet_sent_at: string | null;
  mailjet_recipient_count: number | null;
}

// Enough for any real week; a bound so a pile of stuck runs can't crowd the list.
const MAX_RUNS = 6;

export interface NewsletterRunState {
  /** The issue shown: the one picked, or else the newest. */
  run: NewsletterRun | null;
  /** Every issue worth showing, newest first. */
  runs: NewsletterRun[];
  /** Show another issue from the list. */
  selectRun: (workflowRunId: string) => void;
  /** The workflow's own word on what it is doing, while it runs. */
  stepLabel: string | null;
  /** A decision sent and not yet picked up by the run, or null. */
  sentDecision: string | null;
  /** Record a decision just sent from this page. */
  markSent: (decision: string) => void;
}

const NewsletterRunContext = createContext<NewsletterRunState>({
  run: null,
  runs: [],
  selectRun: () => {},
  stepLabel: null,
  sentDecision: null,
  markSent: () => {},
});

export function useNewsletterRun(): NewsletterRunState {
  return useContext(NewsletterRunContext);
}

export function NewsletterRunProvider({ children }: { children: React.ReactNode }) {
  const [runs, setRuns] = useState<NewsletterRun[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const run = runs.find((r) => r.workflow_run_id === selectedId) ?? runs[0] ?? null;
  const [stepLabel, setStepLabel] = useState<string | null>(null);
  // The decision just sent from this page, until the run's row moves on.
  const [sent, setSent] = useState<{ runId: string; gateKey: string; decision: string } | null>(null);

  const refresh = useCallback(async () => {
    const supabase = createClient();
    // Active runs show for two weeks; terminal notices only for a day, so
    // neither an old failure nor a stuck gate haunts the page forever.
    const cutoff = new Date(Date.now() - NOTICE_WINDOW_MS).toISOString();
    const activeCutoff = new Date(Date.now() - ACTIVE_WINDOW_MS).toISOString();
    const { data } = await supabase
      .from('newsletter_runs')
      .select(
        'workflow_run_id, status, time_range, started_at, gate_message, gate_draft_markdown, notes, pending_decision, shortlist, publication_name, mailjet_handoff, mailjet_draft_id, mailjet_draft_requested_at, mailjet_handoff_error, mailjet_handed_off_at, mailjet_test_sent_at, mailjet_test_recipients, mailjet_scheduled_for, mailjet_sent_at, mailjet_recipient_count',
      )
      .or(
        [
          `and(status.in.(${ACTIVE_STATUSES.join(',')}),started_at.gt.${activeCutoff})`,
          `and(status.in.(${NOTICE_STATUSES.join(',')}),started_at.gt.${cutoff})`,
          // An issue in Mailjet stays until it is sent, then for a day after.
          `and(status.eq.completed,mailjet_draft_id.not.is.null,started_at.gt.${activeCutoff},or(mailjet_sent_at.is.null,mailjet_sent_at.gt.${cutoff}))`,
          // A saved issue whose Mailjet draft wasn't made, so HQ can offer to make it.
          `and(status.eq.completed,mailjet_handoff.is.true,mailjet_draft_id.is.null,started_at.gt.${activeCutoff})`,
        ].join(','),
      )
      .is('discarded_at', null)
      .order('started_at', { ascending: false })
      .limit(MAX_RUNS);
    setRuns((data as NewsletterRun[] | null) ?? []);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useRealtimeSubscription(
    'newsletter_runs',
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const runId = run?.workflow_run_id;

  const refreshProgress = useCallback(async () => {
    if (!runId) {
      setStepLabel(null);
      return;
    }
    const supabase = createClient();
    const { data } = await supabase
      .from('workflow_progress')
      .select('step_label')
      .eq('workflow_run_id', runId)
      .maybeSingle();
    setStepLabel((data?.step_label as string | undefined) ?? null);
  }, [runId]);

  useEffect(() => {
    void refreshProgress();
  }, [refreshProgress]);

  useRealtimeSubscription(
    'workflow_progress',
    useCallback(() => {
      void refreshProgress();
    }, [refreshProgress]),
    runId ? `workflow_run_id=eq.${runId}` : undefined,
  );

  // Once the run is seen moving, the gate it answered is behind it: if the same
  // gate comes back (a reworked shortlist), show it again even if it reads the same.
  const runStatus = run?.status;
  useEffect(() => {
    if (runStatus === 'running') setSent((prev) => (prev && prev.gateKey ? { ...prev, gateKey: '' } : prev));
  }, [runStatus]);

  // A decision counts as sent while the row is still at the gate it answered.
  // Once the row changes (running, the next gate, or the same gate with a new
  // shortlist) the key no longer matches and the page follows the row again.
  const gateKey = run ? `${run.status}:${run.gate_message ?? ''}` : '';
  const sentHere = run && sent?.runId === run.workflow_run_id ? sent : null;
  const sentDecision = !run
    ? null
    : sentHere && (sentHere.gateKey === gateKey || run.status === 'running')
      ? sentHere.decision
      : run.pending_decision != null
        ? ((run.pending_decision as { decision?: string }).decision ?? 'approve')
        : null;

  const markSent = useCallback(
    (decision: string) => {
      if (run) setSent({ runId: run.workflow_run_id, gateKey, decision });
    },
    [run, gateKey],
  );

  return (
    <NewsletterRunContext.Provider value={{ run, runs, selectRun: setSelectedId, stepLabel, sentDecision, markSent }}>
      {children}
    </NewsletterRunContext.Provider>
  );
}
