'use client';

import Link from 'next/link';
import { Newspaper } from 'lucide-react';
import { StatusChip } from '@platform/ui/StatusChip';
import { GATE_STATUSES, NOTICE_STATUSES, useNewsletterRun } from './NewsletterRunProvider';
import { editionLine, SENT_LABEL } from './NewsletterReview';
import styles from './ContentInbox.module.css';

const WAITING_LABEL: Record<string, string> = {
  suspended_gate1: 'Stories ready for you to pick',
  suspended_gate2: 'Draft ready for your review',
  suspended_hold: 'On hold',
};

/** The newsletter run pinned at the top of the inbox list, while there is one.
 *  It opens the review in the draft pane, like any other draft. */
export function NewsletterInboxRow({ href, selected }: { href: string; selected: boolean }) {
  const { run, runs, stepLabel, sentDecision } = useNewsletterRun();
  if (!run) return null;

  // In Mailjet: waiting for you to send it, scheduled, or sent.
  const inMailjet = run.status === 'completed' && Boolean(run.mailjet_draft_id);
  const mailjetLine = run.mailjet_sent_at
    ? 'Sent'
    : run.mailjet_scheduled_for
      ? 'Scheduled in Mailjet'
      : 'In Mailjet, ready to send';
  const waiting = (GATE_STATUSES.includes(run.status) && sentDecision === null) || (inMailjet && !run.mailjet_sent_at && !run.mailjet_scheduled_for);
  const notice = NOTICE_STATUSES.includes(run.status);
  const line = notice
    ? run.status === 'failed'
      ? "Couldn't be finished"
      : 'No stories to run'
    : inMailjet
      ? mailjetLine
      : waiting
        ? WAITING_LABEL[run.status]
        : (stepLabel ?? (sentDecision ? SENT_LABEL[sentDecision] : null) ?? 'Working on it');

  return (
    <div>
      <h2 className={styles.day}>{waiting ? 'Waiting for you' : 'Newsletter'}</h2>
      <ul className={styles.rows}>
        <li className={styles.row} data-selected={selected || undefined} data-waiting={waiting || undefined}>
          <Link href={href} className={styles.rowLink} aria-current={selected ? 'true' : undefined}>
            <span className={styles.rowMain}>
              <span className={styles.rowTitle}>
                <Newspaper size={16} strokeWidth={1.5} aria-hidden="true" />
                <span className={styles.titleText}>{run.publication_name ?? 'Newsletter'}</span>
              </span>
              <span className={styles.excerpt}>
                {line}
                {runs.length > 1 ? ` · ${runs.length} open issues` : ''}
              </span>
              <span className={styles.chips}>
                <StatusChip
                  label={editionLine({ ...run, publication_name: 'Newsletter' })}
                  color={notice ? (run.status === 'failed' ? 'destructive' : 'warning') : waiting ? 'accent' : 'neutral'}
                />
              </span>
            </span>
          </Link>
        </li>
      </ul>
    </div>
  );
}
