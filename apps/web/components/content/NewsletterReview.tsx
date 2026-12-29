'use client';

import { useState, useTransition } from 'react';
import { Button } from '@platform/ui/Button';
import { StatusChip } from '@platform/ui/StatusChip';
import { useToast } from '@platform/ui/ToastProvider';
import { MarkdownRecordDisplay } from '@/components/company/MarkdownRecordDisplay';
import { submitNewsletterGateDecision } from '@/app/actions/newsletter';
import {
  NEWSLETTER_STEPS,
  parseFigureChecks,
  parseScorecard,
  readShortlist,
  readableGateMessage,
  splitIssue,
  stepOf,
  sectionPart,
  editableBody,
  leadIntro,
  type EditablePart,
} from '@/lib/content/newsletterReview';
import { GATE_STATUSES, NOTICE_STATUSES, useNewsletterRun, type NewsletterRun } from './NewsletterRunProvider';
import { NewsletterMailjet } from './NewsletterMailjet';
import { NewsletterMailjetMissing } from './NewsletterMailjetMissing';
import { NewsletterFeatureImage } from './NewsletterFeatureImage';
import { NewsletterIssueBar } from './NewsletterIssueBar';
import styles from './NewsletterReview.module.css';

// The newsletter run in the inbox's draft pane (/content?item=newsletter-review).
// At a gate it lays out what is waiting (Rex's stories, or the issue as
// subscribers will read it) with the decision buttons; between gates it shows
// where the run is. Decisions go to newsletter_runs.pending_decision, which the
// agents-side listener picks up to resume the run.

type Decision =
  | { decision: 'approve' }
  | { decision: 'adjust'; adjustment: string }
  | { decision: 'publish' }
  | { decision: 'hold' }
  | { decision: 'revise'; storyNumber: number; instruction: string }
  | { decision: 'edit'; part: EditablePart; storyNumber?: number; title?: string; body: string };

// What the pane says between pressing a button and the run moving on.
export const SENT_LABEL: Record<string, string> = {
  approve: 'Stories approved. Drafting them now…',
  adjust: 'Changes sent. Reworking the shortlist…',
  publish: 'Saving the newsletter…',
  revise: 'Revision sent. Redrafting the story…',
  edit: 'Saving your edit…',
  hold: 'Holding the newsletter…',
};

const EDITION_LABEL: Record<string, string> = { week: 'Weekly', fortnight: 'Fortnightly', month: 'Monthly' };

export function editionLine(run: Pick<NewsletterRun, 'time_range' | 'started_at' | 'publication_name'>): string {
  const day = new Date(run.started_at).toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Australia/Melbourne',
  });
  return [run.publication_name ?? 'Newsletter', EDITION_LABEL[run.time_range] ?? run.time_range, day].join(' · ');
}

export function Steps({ step }: { step: number }) {
  return (
    <ol className={styles.steps} aria-label={`Step ${step} of ${NEWSLETTER_STEPS.length}`}>
      {NEWSLETTER_STEPS.map((label, i) => (
        <li
          key={label}
          className={styles.step}
          data-state={i + 1 < step ? 'done' : i + 1 === step ? 'current' : 'next'}
          aria-current={i + 1 === step ? 'step' : undefined}
        >
          <span className={styles.stepBar} aria-hidden="true" />
          <span className={styles.stepLabel}>{label}</span>
        </li>
      ))}
    </ol>
  );
}

export function NewsletterReview() {
  const { run, stepLabel, sentDecision, markSent } = useNewsletterRun();

  if (!run) {
    return (
      <div className={styles.pane}>
        <p className={styles.quiet}>No newsletter is waiting for you. Run newsletter starts one.</p>
      </div>
    );
  }

  if (NOTICE_STATUSES.includes(run.status)) {
    const failed = run.status === 'failed';
    return (
      <div className={styles.pane}>
        <NewsletterIssueBar />
        <header className={styles.header}>
          <div className={styles.heading}>
            <span className={styles.kicker}>{editionLine(run)}</span>
            <h2 className={styles.question}>{failed ? "This newsletter couldn't be finished" : 'No stories to run'}</h2>
          </div>
          <StatusChip label={failed ? 'Failed' : 'No stories'} color={failed ? 'destructive' : 'warning'} />
        </header>
        {(run.notes ?? run.gate_message) && <p className={styles.reason}>{run.notes ?? run.gate_message}</p>}
      </div>
    );
  }

  // Step 4: the issue is a draft campaign in Mailjet, to test, schedule or send.
  if (run.status === 'completed' && run.mailjet_draft_id) {
    return <NewsletterMailjet key={run.workflow_run_id} run={run} edition={editionLine(run)} Steps={Steps} />;
  }

  // Saved, but the draft campaign wasn't made in Mailjet: offer to make it.
  if (run.status === 'completed' && run.mailjet_handoff) {
    return <NewsletterMailjetMissing key={run.workflow_run_id} run={run} edition={editionLine(run)} Steps={Steps} />;
  }

  const passedGate1 = run.gate_message != null;
  const atGate = GATE_STATUSES.includes(run.status) && sentDecision === null;

  if (!atGate) {
    const step =
      sentDecision === 'approve' ? 2 : sentDecision === 'publish' ? 4 : sentDecision === 'edit' ? 3 : stepOf(run.status, passedGate1);
    const label =
      (run.status !== 'running' && sentDecision ? SENT_LABEL[sentDecision] : null) ??
      stepLabel ??
      (sentDecision ? SENT_LABEL[sentDecision] : null) ??
      'Newsletter starting…';
    return (
      <div className={styles.pane}>
        <NewsletterIssueBar />
        <header className={styles.header}>
          <div className={styles.heading}>
            <span className={styles.kicker}>{editionLine(run)}</span>
            <h2 className={styles.question}>Working on it</h2>
          </div>
        </header>
        <Steps step={step} />
        <p className={styles.progress} role="status">
          {label}
        </p>
        <p className={styles.quiet}>You&apos;ll get an email when the next step needs you.</p>
      </div>
    );
  }

  return <GateReview key={`${run.workflow_run_id}:${run.status}`} run={run} onSent={markSent} />;
}

function GateReview({ run, onSent }: { run: NewsletterRun; onSent: (decision: string) => void }) {
  const { success, error } = useToast();
  const [isPending, startTransition] = useTransition();
  const [changesOpen, setChangesOpen] = useState(false);
  const [changes, setChanges] = useState('');
  const [revising, setRevising] = useState<number | null>(null);
  const [instruction, setInstruction] = useState('');
  // The part being edited by hand: 'intro', 'outro' or 'story-<n>'.
  const [editing, setEditing] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editBody, setEditBody] = useState('');

  const isGate1 = run.status === 'suspended_gate1';
  const held = run.status === 'suspended_hold';

  const submit = (decision: Decision, confirmation: string) => {
    startTransition(async () => {
      const result = await submitNewsletterGateDecision(run.workflow_run_id, decision);
      if (result.error) {
        error(result.error);
        return;
      }
      success(confirmation);
      onSent(decision.decision);
    });
  };

  if (isGate1) {
    const shortlist = readShortlist(run.shortlist);
    const count = shortlist?.picks.length ?? 0;
    return (
      <div className={styles.pane}>
        <NewsletterIssueBar />
        <header className={styles.header}>
          <div className={styles.heading}>
            <span className={styles.kicker}>{editionLine(run)}</span>
            <h2 className={styles.question}>Pick this week&apos;s stories</h2>
          </div>
        </header>
        <Steps step={1} />

        {shortlist ? (
          <>
            <p className={styles.quiet}>
              Rex recommends {count} of {shortlist.picks.length + shortlist.spares.length} stories.
            </p>
            <ol className={styles.stories}>
              {shortlist.picks.map((s, i) => (
                <li key={s.id} className={styles.card}>
                  <div className={styles.cardTop}>
                    <span className={styles.number}>{String(i + 1).padStart(2, '0')}</span>
                    <h3 className={styles.storyTitle}>{s.title}</h3>
                  </div>
                  {s.angle && <p className={styles.angle}>{s.angle}</p>}
                  <span className={styles.meta}>
                    <span className={styles.score}>Data {s.dataCompleteness}/10</span>
                    {s.needsResearch && <StatusChip label="Needs research" color="warning" />}
                  </span>
                </li>
              ))}
            </ol>
            {shortlist.spares.length > 0 && (
              <section className={styles.spares} aria-label="Spares">
                <h3 className={styles.sectionLabel}>Spares</h3>
                <ul className={styles.spareList}>
                  {shortlist.spares.map((s, i) => (
                    <li key={s.id} className={styles.spare}>
                      <span className={styles.number}>{String.fromCharCode(65 + i)}</span>
                      <span>
                        <span className={styles.spareTitle}>{s.title}</span>
                        {s.angle && <span className={styles.spareAngle}>{s.angle}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        ) : (
          run.gate_message && <p className={styles.message}>{readableGateMessage(run.gate_message)}</p>
        )}

        {changesOpen && (
          <div className={styles.form}>
            <label htmlFor="newsletter-changes" className={styles.formLabel}>
              What should Rex change?
            </label>
            <textarea
              id="newsletter-changes"
              className={styles.textarea}
              value={changes}
              onChange={(e) => setChanges(e.target.value)}
              placeholder="e.g. swap story 3 for spare B, or more on custody"
              rows={3}
            />
          </div>
        )}

        <div className={styles.actions}>
          {changesOpen ? (
            <>
              <Button variant="secondary" disabled={isPending} onClick={() => setChangesOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                className={styles.primary}
                loading={isPending}
                disabled={changes.trim().length === 0}
                onClick={() => submit({ decision: 'adjust', adjustment: changes.trim() }, 'Sent to Rex.')}
              >
                Send to Rex
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" disabled={isPending} onClick={() => setChangesOpen(true)}>
                Ask for changes
              </Button>
              <Button
                variant="primary"
                className={styles.primary}
                loading={isPending}
                onClick={() => submit({ decision: 'approve' }, 'Approved. Charlie is drafting now.')}
              >
                {count > 0 ? `Approve ${count} stories` : 'Approve stories'}
              </Button>
            </>
          )}
        </div>
      </div>
    );
  }

  const scorecard = parseScorecard(run.gate_message);
  const figureChecks = parseFigureChecks(run.gate_message);
  const { lead, sections } = splitIssue(run.gate_draft_markdown, scorecard);
  // From 28 Dec 2026 the intro has no heading and sits in the lead.
  const introInLead = sections.some((s) => sectionPart(s) === 'intro') ? '' : leadIntro(lead);

  const startEdit = (key: string, title: string, body: string) => {
    setRevising(null);
    setEditing(key);
    setEditTitle(title);
    setEditBody(body);
  };

  const editForm = (part: EditablePart, storyNumber?: number) => {
    const id = storyNumber ? `edit-story-${storyNumber}` : `edit-${part}`;
    const what = part === 'story' ? `story ${storyNumber}` : part === 'intro' ? 'the intro' : 'the sign-off';
    return (
      <div className={styles.form}>
        {part === 'story' && (
          <>
            <label htmlFor={`${id}-title`} className={styles.formLabel}>
              Heading
            </label>
            <input
              id={`${id}-title`}
              className={styles.input}
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
            />
          </>
        )}
        <label htmlFor={id} className={styles.formLabel}>
          {part === 'story' ? 'Text' : part === 'intro' ? 'Intro' : 'Sign-off'}
        </label>
        <textarea
          id={id}
          className={styles.textarea}
          value={editBody}
          onChange={(e) => setEditBody(e.target.value)}
          rows={part === 'story' ? 12 : 5}
        />
        <p className={styles.quiet}>
          It goes in as you write it. **Bold**, *italic* and [links](https://example.com) work
          {part === 'story' ? ", and the Further reading links stay as they are" : ''}.
        </p>
        <div className={styles.formActions}>
          <Button variant="ghost" size="sm" disabled={isPending} onClick={() => setEditing(null)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            loading={isPending}
            disabled={editBody.trim().length === 0}
            onClick={() =>
              submit(
                {
                  decision: 'edit',
                  part,
                  ...(storyNumber ? { storyNumber, title: editTitle.trim() } : {}),
                  body: editBody.trim(),
                },
                `Saving your edit to ${what}.`,
              )
            }
          >
            Save edit
          </Button>
        </div>
      </div>
    );
  };
  const primaryLabel = run.mailjet_handoff ? 'Send to Mailjet as a draft' : 'Save to the content pipeline';

  return (
    <div className={styles.pane}>
      <NewsletterIssueBar />
      <header className={styles.header}>
        <div className={styles.heading}>
          <span className={styles.kicker}>{editionLine(run)}</span>
          <h2 className={styles.question}>{held ? 'On hold. Ready when you are' : 'Does this issue read right?'}</h2>
        </div>
      </header>
      <Steps step={3} />
      {run.mailjet_handoff && (
        <p className={styles.quiet}>It goes to Mailjet as a draft campaign. Nothing reaches subscribers until you send it from here or from Mailjet.</p>
      )}

      {sections.length === 0 && run.gate_message && <p className={styles.message}>{readableGateMessage(run.gate_message)}</p>}

      <div className={styles.issue}>
        <NewsletterFeatureImage workflowRunId={run.workflow_run_id} />
        {lead && (
          <div className={styles.card}>
            <span className={styles.sectionLabel}>As subscribers will see it</span>
            <MarkdownRecordDisplay content={lead} />
            {introInLead &&
              (editing === 'intro' ? (
                editForm('intro')
              ) : (
                <div>
                  <Button variant="secondary" size="sm" disabled={isPending} onClick={() => startEdit('intro', '', introInLead)}>
                    Edit the intro
                  </Button>
                </div>
              ))}
          </div>
        )}
        {sections.map((section, i) => (
          <section key={`${i}:${section.heading}`} className={styles.card}>
            {section.story && (
              <span className={styles.meta}>
                <span className={styles.number}>Story {section.story.number}</span>
                <span className={styles.score} data-flagged={section.story.flagged || undefined}>
                  {section.story.score}
                </span>
              </span>
            )}
            <MarkdownRecordDisplay content={section.markdown} />
            {section.story && figureChecks.get(section.story.number) && (
              <p className={styles.missing}>
                No source behind this story gives {figureChecks.get(section.story.number)!.length === 1 ? 'this figure' : 'these figures'}:{' '}
                {figureChecks.get(section.story.number)!.join(', ')}. Check {figureChecks.get(section.story.number)!.length === 1 ? 'it' : 'them'} before it goes out.
              </p>
            )}
            {section.story?.missing && (
              <p className={styles.missing}>
                Charlie couldn&apos;t write this story. Ask for a change to have him try again.
              </p>
            )}
            {(() => {
              const part = sectionPart(section);
              if (!part || part === 'story') return null;
              return editing === part ? (
                editForm(part)
              ) : (
                <div>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={isPending}
                    onClick={() => startEdit(part, '', editableBody(section))}
                  >
                    {part === 'intro' ? 'Edit the intro' : 'Edit the sign-off'}
                  </Button>
                </div>
              );
            })()}
            {section.story && editing === `story-${section.story.number}` && editForm('story', section.story.number)}
            {section.story &&
              editing !== `story-${section.story.number}` &&
              (revising === section.story.number ? (
                <div className={styles.form}>
                  <label htmlFor={`revise-${section.story.number}`} className={styles.formLabel}>
                    What should change in this story?
                  </label>
                  <textarea
                    id={`revise-${section.story.number}`}
                    className={styles.textarea}
                    value={instruction}
                    onChange={(e) => setInstruction(e.target.value)}
                    rows={3}
                  />
                  <div className={styles.formActions}>
                    <Button variant="ghost" size="sm" disabled={isPending} onClick={() => setRevising(null)}>
                      Cancel
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      loading={isPending}
                      disabled={instruction.trim().length === 0}
                      onClick={() =>
                        submit(
                          { decision: 'revise', storyNumber: section.story!.number, instruction: instruction.trim() },
                          `Redrafting story ${section.story!.number}.`,
                        )
                      }
                    >
                      Redraft this story
                    </Button>
                  </div>
                </div>
              ) : (
                <div className={styles.buttonRow}>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={isPending}
                    onClick={() => startEdit(`story-${section.story!.number}`, section.heading, editableBody(section))}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={isPending}
                    onClick={() => {
                      setEditing(null);
                      setRevising(section.story!.number);
                      setInstruction('');
                    }}
                  >
                    Ask for a change
                  </Button>
                </div>
              ))}
          </section>
        ))}
      </div>

      <div className={styles.actions}>
        {!held && (
          <Button
            variant="secondary"
            disabled={isPending}
            onClick={() => submit({ decision: 'hold' }, 'On hold. Pick it up whenever you like.')}
          >
            Hold
          </Button>
        )}
        <Button
          variant="primary"
          className={styles.primary}
          loading={isPending}
          onClick={() => submit({ decision: 'publish' }, run.mailjet_handoff ? 'Sending to Mailjet.' : 'Saving it.')}
        >
          {primaryLabel}
        </Button>
      </div>
    </div>
  );
}
