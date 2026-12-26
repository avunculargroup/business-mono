'use client';

import { useState, useTransition } from 'react';
import { Button } from '@platform/ui/Button';
import { ConfirmDialog } from '@platform/ui/ConfirmDialog';
import { useToast } from '@platform/ui/ToastProvider';
import { discardNewsletterRun } from '@/app/actions/newsletter';
import { discardBlock, issueStage } from '@/lib/content/newsletterReview';
import { useNewsletterRun, type NewsletterRun } from './NewsletterRunProvider';
import styles from './NewsletterReview.module.css';

// The top of the newsletter review: the open issues to switch between, when
// there is more than one, and Discard for the issue shown. Discard asks first,
// and the server checks again that the issue can still be discarded.

export function issueStarted(run: Pick<NewsletterRun, 'started_at'>): string {
  return new Date(run.started_at).toLocaleString('en-AU', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Australia/Melbourne',
  });
}

export function NewsletterIssueBar() {
  const { run, runs, selectRun } = useNewsletterRun();
  const { success, error } = useToast();
  const [confirming, setConfirming] = useState(false);
  const [isPending, startTransition] = useTransition();
  if (!run) return null;

  const canDiscard = discardBlock(run) === null;
  const inMailjet = run.status === 'completed';

  const discard = () => {
    startTransition(async () => {
      const result = await discardNewsletterRun(run.workflow_run_id);
      setConfirming(false);
      if (result.error) {
        error(result.error);
        return;
      }
      success('Discarded.');
    });
  };

  if (runs.length < 2 && !canDiscard) return null;

  return (
    <div className={styles.issueBar}>
      {runs.length > 1 ? (
        <nav aria-label="Open issues" className={styles.issueList}>
          {runs.map((r) => {
            const current = r.workflow_run_id === run.workflow_run_id;
            return (
              <button
                key={r.workflow_run_id}
                type="button"
                className={styles.issueTab}
                aria-current={current ? 'true' : undefined}
                onClick={() => selectRun(r.workflow_run_id)}
              >
                <span className={styles.issueTabStage}>{issueStage(r)}</span>
                <span className={styles.issueTabDate}>{issueStarted(r)}</span>
              </button>
            );
          })}
        </nav>
      ) : (
        <span />
      )}
      {canDiscard && (
        <Button variant="ghost" size="sm" disabled={isPending} onClick={() => setConfirming(true)}>
          Discard
        </Button>
      )}
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Discard this issue?"
        description={
          inMailjet
            ? `The issue started ${issueStarted(run)} leaves HQ and won't be sent from here. Its draft stays in Mailjet, where you can delete it.`
            : `The issue started ${issueStarted(run)} stops here and leaves HQ. It won't be drafted, saved or sent.`
        }
        confirmLabel="Discard issue"
        loading={isPending}
        onConfirm={discard}
      />
    </div>
  );
}
