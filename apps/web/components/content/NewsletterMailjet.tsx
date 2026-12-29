'use client';

import { useCallback, useEffect, useState, useTransition } from 'react';
import { Button } from '@platform/ui/Button';
import { ConfirmDialog } from '@platform/ui/ConfirmDialog';
import { useToast } from '@platform/ui/ToastProvider';
import {
  cancelMailjetSchedule,
  loadMailjetCampaign,
  requestMailjetDraftUpdate,
  scheduleMailjetCampaign,
  sendMailjetCampaign,
  sendMailjetTest,
} from '@/app/actions/newsletterMailjet';
import { nextTuesdayMorning, sendTimeLabel, zonedLocalToDate, type CampaignSummary } from '@/lib/newsletter/mailjetCampaign';
import type { NewsletterRun } from './NewsletterRunProvider';
import { NewsletterFeatureImage } from './NewsletterFeatureImage';
import { NewsletterIssueBar } from './NewsletterIssueBar';
import styles from './NewsletterReview.module.css';

// Step 4 of the newsletter review: the issue is a draft campaign in Mailjet.
// A director sends a test to addresses they type, then schedules the campaign
// or sends it now. Schedule and Send each open a confirm that names the list
// and how many subscribers it reaches; the server checks the list is still that
// size before it acts. Nothing here runs without a press.

type Props = {
  run: NewsletterRun;
  edition: string;
  Steps: (props: { step: number }) => React.ReactElement;
};

const plural = (n: number) => `${n.toLocaleString('en-AU')} subscriber${n === 1 ? '' : 's'}`;

export function NewsletterMailjet({ run, edition, Steps }: Props) {
  const { success, error } = useToast();
  const [campaign, setCampaign] = useState<CampaignSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [testTo, setTestTo] = useState('');
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [when, setWhen] = useState(() => nextTuesdayMorning());
  const [confirm, setConfirm] = useState<'send' | 'schedule' | null>(null);
  const [isPending, startTransition] = useTransition();
  // An update of the draft's content, asked for here, until the agents finish it.
  const [updateAsked, setUpdateAsked] = useState(false);
  const updating = updateAsked || Boolean(run.mailjet_draft_requested_at);
  useEffect(() => {
    setUpdateAsked(false);
  }, [run.mailjet_handed_off_at, run.mailjet_handoff_error]);

  const load = useCallback(async () => {
    const result = await loadMailjetCampaign(run.workflow_run_id);
    if ('error' in result) {
      setLoadError(result.error);
      return;
    }
    setLoadError(null);
    setCampaign(result.campaign);
    setTestTo((prev) => prev || result.signedInEmail || '');
  }, [run.workflow_run_id]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = (fn: () => Promise<{ error: string } | { success: true }>, done: string) => {
    startTransition(async () => {
      const result = await fn();
      setConfirm(null);
      if ('error' in result) {
        error(result.error);
      } else {
        success(done);
        setScheduleOpen(false);
      }
      await load();
    });
  };

  if (loadError) {
    return (
      <div className={styles.pane}>
        <NewsletterIssueBar />
        <Header edition={edition} title="In Mailjet" />
        <Steps step={4} />
        <p className={styles.reason}>{loadError}</p>
        <div>
          <Button variant="secondary" onClick={() => void load()}>
            Try again
          </Button>
        </div>
      </div>
    );
  }

  if (!campaign) {
    return (
      <div className={styles.pane}>
        <NewsletterIssueBar />
        <Header edition={edition} title="In Mailjet" />
        <Steps step={4} />
        <p className={styles.progress} role="status">
          Checking the campaign in Mailjet…
        </p>
      </div>
    );
  }

  const audience = plural(campaign.recipients);
  const scheduledAt = campaign.scheduledFor ? new Date(campaign.scheduledFor) : null;
  const whenDate = zonedLocalToDate(when);
  const title =
    campaign.state === 'sent'
      ? `Sent to ${plural(run.mailjet_recipient_count ?? campaign.recipients)}`
      : campaign.state === 'scheduled'
        ? `Scheduled for ${scheduledAt ? sendTimeLabel(scheduledAt) : 'later'}`
        : campaign.state === 'draft'
          ? 'Ready to send'
          : 'This campaign changed in Mailjet';

  return (
    <div className={styles.pane}>
      <NewsletterIssueBar />
      <Header edition={edition} title={title} />
      <Steps step={campaign.state === 'sent' ? 5 : 4} />

      <div className={styles.card}>
        <span className={styles.sectionLabel}>The campaign</span>
        <dl className={styles.facts}>
          <dt>To</dt>
          <dd>
            {campaign.listName} · {audience}
          </dd>
          <dt>From</dt>
          <dd>
            {campaign.senderName} &lt;{campaign.senderEmail}&gt;
          </dd>
          <dt>Subject</dt>
          <dd>{campaign.subject}</dd>
        </dl>
      </div>

      {campaign.state === 'other' && (
        <p className={styles.reason}>
          The campaign isn&apos;t a draft in Mailjet any more (it may have been archived or changed there), so HQ
          won&apos;t send it. Open it in Mailjet to see where it stands.
        </p>
      )}

      {campaign.state === 'draft' && (
        <NewsletterFeatureImage
          workflowRunId={run.workflow_run_id}
          note="The Mailjet draft takes a new pick when you press Update with the latest design."
        />
      )}

      {campaign.state === 'draft' && (
        <div className={styles.card}>
          <span className={styles.sectionLabel}>The draft&apos;s design</span>
          {updating ? (
            <p className={styles.progress} role="status">
              Updating the draft in Mailjet with the latest design…
            </p>
          ) : (
            <>
              <p className={styles.quiet}>
                {run.mailjet_handed_off_at ? `Last made ${sendTimeLabel(new Date(run.mailjet_handed_off_at))}. ` : ''}
                If the email&apos;s design, From name or list has changed since, update the draft. It sends nothing, so send a new test after.
              </p>
              {run.mailjet_handoff_error && <p className={styles.reason}>{run.mailjet_handoff_error}</p>}
              <div>
                <Button
                  variant="secondary"
                  disabled={isPending}
                  onClick={() =>
                    startTransition(async () => {
                      const result = await requestMailjetDraftUpdate(run.workflow_run_id);
                      if ('error' in result) error(result.error);
                      else setUpdateAsked(true);
                    })
                  }
                >
                  Update with the latest design
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {campaign.state !== 'sent' && campaign.state !== 'other' && (
        <div className={styles.card}>
          <label htmlFor="newsletter-test-to" className={styles.sectionLabel}>
            Send a test
          </label>
          <p className={styles.quiet}>It goes only to the addresses here, up to five. Subscribers get nothing.</p>
          <div className={styles.inline}>
            <input
              id="newsletter-test-to"
              className={styles.input}
              type="text"
              inputMode="email"
              autoComplete="email"
              value={testTo}
              onChange={(e) => setTestTo(e.target.value)}
              placeholder="you@example.com"
            />
            <Button
              variant="secondary"
              loading={isPending && confirm === null && !scheduleOpen}
              disabled={isPending || testTo.trim().length === 0}
              onClick={() =>
                act(
                  () => sendMailjetTest(run.workflow_run_id, testTo),
                  `Test sent to ${testTo.trim()}. It should arrive in a minute or two.`,
                )
              }
            >
              Send test
            </Button>
          </div>
          {run.mailjet_test_sent_at && (
            <p className={styles.quiet}>
              Last test {sendTimeLabel(new Date(run.mailjet_test_sent_at))} to{' '}
              {(run.mailjet_test_recipients ?? []).join(', ')}.
            </p>
          )}
        </div>
      )}

      {campaign.state === 'draft' && scheduleOpen && (
        <div className={styles.form}>
          <label htmlFor="newsletter-send-at" className={styles.formLabel}>
            When should it go? (Melbourne time)
          </label>
          <input
            id="newsletter-send-at"
            className={styles.input}
            type="datetime-local"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
          />
        </div>
      )}

      {campaign.state === 'sent' && (
        <p className={styles.quiet}>It went to the {campaign.listName} list. Mailjet has the opens and clicks.</p>
      )}

      <div className={styles.actions}>
        {campaign.state === 'draft' &&
          (scheduleOpen ? (
            <>
              <Button variant="secondary" disabled={isPending} onClick={() => setScheduleOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                className={styles.primary}
                disabled={isPending || !whenDate}
                onClick={() => setConfirm('schedule')}
              >
                Schedule
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" disabled={isPending} onClick={() => setScheduleOpen(true)}>
                Schedule
              </Button>
              <Button
                variant="primary"
                className={styles.primary}
                disabled={isPending || campaign.recipients === 0}
                onClick={() => setConfirm('send')}
              >
                Send now
              </Button>
            </>
          ))}
        {campaign.state === 'scheduled' && (
          <Button
            variant="secondary"
            loading={isPending}
            onClick={() => act(() => cancelMailjetSchedule(run.workflow_run_id), 'Schedule cancelled. It is a draft again.')}
          >
            Cancel schedule
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={confirm === 'send'}
        onClose={() => setConfirm(null)}
        title={`Send to ${audience} now?`}
        description={`"${campaign.subject}" goes to everyone on the ${campaign.listName} list in Mailjet straight away. It can't be called back.`}
        confirmLabel={`Send to ${audience}`}
        destructive={false}
        loading={isPending}
        onConfirm={() =>
          act(() => sendMailjetCampaign(run.workflow_run_id, campaign.recipients), `Sent to ${audience}.`)
        }
      />
      <ConfirmDialog
        open={confirm === 'schedule'}
        onClose={() => setConfirm(null)}
        title={whenDate ? `Schedule for ${sendTimeLabel(whenDate)}?` : 'Schedule it?'}
        description={`"${campaign.subject}" goes to the ${audience} on the ${campaign.listName} list at that time, Melbourne time. You can cancel the schedule here until then.`}
        confirmLabel={`Schedule for ${audience}`}
        destructive={false}
        loading={isPending}
        onConfirm={() =>
          act(
            () => scheduleMailjetCampaign(run.workflow_run_id, when, campaign.recipients),
            whenDate ? `Scheduled for ${sendTimeLabel(whenDate)}.` : 'Scheduled.',
          )
        }
      />
    </div>
  );
}

function Header({ edition, title }: { edition: string; title: string }) {
  return (
    <header className={styles.header}>
      <div className={styles.heading}>
        <span className={styles.kicker}>{edition}</span>
        <h2 className={styles.question}>{title}</h2>
      </div>
    </header>
  );
}
