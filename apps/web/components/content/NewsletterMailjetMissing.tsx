'use client';

import { useEffect, useState, useTransition } from 'react';
import { Button } from '@platform/ui/Button';
import { useToast } from '@platform/ui/ToastProvider';
import { requestMailjetDraft } from '@/app/actions/newsletterMailjet';
import type { NewsletterRun } from './NewsletterRunProvider';
import { NewsletterIssueBar } from './NewsletterIssueBar';
import styles from './NewsletterReview.module.css';

// Step 4 when the issue was saved but never reached Mailjet: the hand-off
// couldn't make the draft campaign (missing settings, or Mailjet refused it).
// "Make Mailjet draft" asks the agents to run the hand-off again. It only
// makes a draft; sending stays a separate press once the draft exists.

type Props = {
  run: NewsletterRun;
  edition: string;
  Steps: (props: { step: number }) => React.ReactElement;
};

export function NewsletterMailjetMissing({ run, edition, Steps }: Props) {
  const { error } = useToast();
  const [isPending, startTransition] = useTransition();
  // Stays on after the press until the draft appears or the hand-off says why it failed.
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (run.mailjet_handoff_error) setAsked(false);
  }, [run.mailjet_handoff_error]);
  const making = isPending || asked || Boolean(run.mailjet_draft_requested_at);

  const make = () => {
    startTransition(async () => {
      const result = await requestMailjetDraft(run.workflow_run_id);
      if ('error' in result) error(result.error);
      else setAsked(true);
    });
  };

  return (
    <div className={styles.pane}>
      <NewsletterIssueBar />
      <header className={styles.header}>
        <div className={styles.heading}>
          <span className={styles.kicker}>{edition}</span>
          <h2 className={styles.question}>{making ? 'Making the Mailjet draft' : 'Not in Mailjet yet'}</h2>
        </div>
      </header>
      <Steps step={4} />
      {making ? (
        <p className={styles.progress} role="status">
          Making the draft campaign in Mailjet…
        </p>
      ) : (
        <>
          <p className={styles.reason}>
            The issue is saved, but its draft campaign wasn&apos;t made in Mailjet.
            {run.mailjet_handoff_error ? ` ${run.mailjet_handoff_error}` : ''}
          </p>
          <p className={styles.quiet}>
            This makes a draft only. Nothing goes to subscribers until you send it.
          </p>
          <div>
            <Button onClick={make} disabled={isPending}>
              Make Mailjet draft
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
