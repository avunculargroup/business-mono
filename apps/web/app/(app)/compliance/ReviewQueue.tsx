'use client';

import { useState, useTransition } from 'react';
import { ShieldCheck, CalendarClock, PencilLine } from 'lucide-react';
import { recordLexReview } from '@/app/actions/complianceReviews';
import { createTemplateVersion, updateTemplateBody } from '@/app/actions/complianceEditing';
import { updateLibraryEntryBody } from '@/app/actions/clientLibrary';
import { updateGlossaryEntryBody } from '@/app/actions/clientGlossary';
import { updateLawEntryBody } from '@/app/actions/clientLaw';
import { BodyEditor } from './BodyEditor';
import {
  GlossaryPreview,
  LibraryPreview,
  ReadEntryButton,
  ReportPreview,
  type GlossaryPreviewEntry,
  type LibraryPreviewEntry,
  type ReportPreviewEntry,
} from './GlossaryPreview';
import {
  daysUntilReview,
  reviewUrgency,
  type ReviewableKind,
  type ReviewableRow,
} from '@/lib/compliance/queue';
import type { DraftChecks } from '@/lib/compliance/draftChecks';
import styles from './compliance.module.css';

export interface QueueItem extends ReviewableRow {
  kind: ReviewableKind;
  /** A short line under the title: artefact type, client type, version. */
  detail: string;
  /** The stored source — a template body, or a library entry's markdown. */
  body?: string;
  version?: string;
  /** How far this version already reached. Templates only. */
  reach?: { accounts: number; packs: number; lastGeneratedAt: string | null };
  /** For a library entry Charlie drafted: Lex's verdict, copy flags, sources. */
  checks?: DraftChecks | null;
}

interface Props {
  awaiting: QueueItem[];
  live: QueueItem[];
  /** Glossary entries by id, for reading the whole entry before reviewing it. */
  glossary?: Record<string, GlossaryPreviewEntry>;
  /** Library entries by id, for the same reason. */
  library?: Record<string, LibraryPreviewEntry>;
  /** Reports by id, for the same reason. */
  reports?: Record<string, ReportPreviewEntry>;
}

/** A year out. A default, not a rule — the field is editable and required. */
function defaultDueDate(): string {
  const date = new Date();
  date.setUTCFullYear(date.getUTCFullYear() + 1);
  return date.toISOString().slice(0, 10);
}

export function ReviewQueue({ awaiting, live, glossary = {}, library = {}, reports = {} }: Props) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [readingId, setReadingId] = useState<string | null>(null);

  const hasPreview = (item: QueueItem) =>
    (item.kind === 'glossary' && glossary[item.id] !== undefined)
    || (item.kind === 'library' && library[item.id] !== undefined)
    || (item.kind === 'report' && reports[item.id] !== undefined);
  const previewFor = (item: QueueItem) =>
    item.kind === 'glossary' ? (
      <GlossaryPreview entry={glossary[item.id]!} />
    ) : item.kind === 'report' ? (
      <ReportPreview entry={reports[item.id]!} />
    ) : (
      <LibraryPreview entry={library[item.id]!} />
    );
  const toggleReading = (key: string) => setReadingId((current) => (current === key ? null : key));

  return (
    <>
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Awaiting review</h2>

        {awaiting.length === 0 ? (
          <p className={styles.empty}>
            Nothing is waiting. New templates and library entries land here as drafts.
          </p>
        ) : (
          <ul className={styles.list}>
            {awaiting.map((item) => (
              <li key={`${item.kind}-${item.id}`} className={styles.card}>
                <div className={styles.cardHead}>
                  <div>
                    <h3 className={styles.cardTitle}>{item.title}</h3>
                    <p className={styles.cardDetail}>
                      <code className={styles.slug}>{item.slug}</code> · {item.detail}
                    </p>
                  </div>
                  <span className={styles.statusBadge}>{item.status.replace(/_/g, ' ')}</span>
                </div>

                {item.checks && <DraftChecksPanel checks={item.checks} />}

                {/* A glossary or library entry is read in full while its
                    review is open, so the review is of what a subscriber will see. */}
                {hasPreview(item)
                  && (readingId === `${item.kind}-${item.id}` || openId === `${item.kind}-${item.id}`)
                  && previewFor(item)}

                {openId === `${item.kind}-${item.id}` ? (
                  <ReviewForm item={item} onCancel={() => setOpenId(null)} />
                ) : (
                  <div className={styles.formActions}>
                    {hasPreview(item) && (
                      <ReadEntryButton
                        reading={readingId === `${item.kind}-${item.id}`}
                        onToggle={() => toggleReading(`${item.kind}-${item.id}`)}
                      />
                    )}

                    <button
                      type="button"
                      className={styles.primaryButton}
                      onClick={() => setOpenId(`${item.kind}-${item.id}`)}
                    >
                      <ShieldCheck size={16} strokeWidth={1.5} />
                      Record review
                    </button>

                    {/* Both kinds. An earlier pass excluded library entries on
                        the grounds that prose has no parser to validate against
                        — which is a reason the editor checks less, not a reason
                        to withhold one, and it left the library uneditable. */}
                    {item.body !== undefined && (
                      <button
                        type="button"
                        className={styles.ghostButton}
                        onClick={() =>
                          setEditingId(editingId === item.id ? null : item.id)
                        }
                      >
                        <PencilLine size={16} strokeWidth={1.5} />
                        {editingId === item.id ? 'Close' : 'Edit body'}
                      </button>
                    )}
                  </div>
                )}

                {editingId === item.id && item.body !== undefined && (
                  <BodyEditor
                    body={item.body}
                    status={item.status}
                    version={item.version ?? ''}
                    onSave={(body) =>
                      item.kind === 'template'
                        ? updateTemplateBody(item.id, body)
                        : item.kind === 'glossary'
                          ? updateGlossaryEntryBody(item.id, body)
                          : item.kind === 'law'
                            ? updateLawEntryBody(item.id, body)
                            : updateLibraryEntryBody(item.id, body)
                    }
                    onNewVersion={(version) =>
                      item.kind === 'template'
                        ? createTemplateVersion(item.id, version)
                        // A library entry has no version column, so there is no
                        // new version to cut. Published means published, and the
                        // remedy is a new entry — said rather than silently
                        // offering a control that cannot work.
                        : Promise.resolve({
                            error: `A published ${item.kind === 'glossary' ? 'glossary' : item.kind === 'law' ? 'law and rulings' : 'library'} entry cannot be revised. Create a new entry and archive this one.`,
                          })
                    }
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Live, and due to be read again</h2>

        {live.length === 0 ? (
          <p className={styles.empty}>Nothing is live yet.</p>
        ) : (
          <ul className={styles.list}>
            {live.map((item) => {
              const days = daysUntilReview(item.reviewDueDate);
              const urgency = reviewUrgency(days);

              return (
                <li key={`${item.kind}-${item.id}`} className={styles.card}>
                  <div className={styles.cardHead}>
                    <div>
                      <h3 className={styles.cardTitle}>{item.title}</h3>
                      <p className={styles.cardDetail}>
                        <code className={styles.slug}>{item.slug}</code> · {item.detail}
                      </p>
                    </div>
                    <span className={`${styles.due} ${styles[urgency]}`}>
                      <CalendarClock size={16} strokeWidth={1.5} />
                      {dueLabel(days, urgency)}
                    </span>
                  </div>

                  {item.reach && <Reach reach={item.reach} />}

                  {hasPreview(item) && (
                    <>
                      <ReadEntryButton
                        reading={readingId === `${item.kind}-${item.id}`}
                        onToggle={() => toggleReading(`${item.kind}-${item.id}`)}
                      />
                      {readingId === `${item.kind}-${item.id}` && previewFor(item)}
                    </>
                  )}

                  {item.kind === 'template' && item.body !== undefined && (
                    <>
                      <button
                        type="button"
                        className={styles.ghostButton}
                        onClick={() => setEditingId(editingId === item.id ? null : item.id)}
                      >
                        <PencilLine size={16} strokeWidth={1.5} />
                        {editingId === item.id ? 'Close' : 'New version'}
                      </button>

                      {editingId === item.id && (
                        <BodyEditor
                          body={item.body}
                          status={item.status}
                          version={item.version ?? ''}
                          onSave={(body) => updateTemplateBody(item.id, body)}
                          onNewVersion={(version) => createTemplateVersion(item.id, version)}
                        />
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}

/**
 * What the drafting pipeline found, beside the draft it found it in.
 *
 * Lex and the copy check are advisory: they tell the founder where to look, and
 * the founder's review is the gate. A draft with nothing flagged still gets
 * read in full, which is why this panel says what was checked as well as what
 * was found.
 */
function DraftChecksPanel({ checks }: { checks: DraftChecks }) {
  const flagged = !checks.lex?.passes || checks.copyFlags.length > 0;
  const unread = checks.sources.filter((source) => !source.read);

  return (
    <div className={`${styles.checks} ${flagged ? styles.checksFlagged : ''}`}>
      <p className={styles.checksHeading}>
        {checks.lex === null
          ? 'Drafted by Charlie. Lex did not record a verdict.'
          : checks.lex.passes
            ? 'Drafted by Charlie. Lex found no advice risk.'
            : 'Drafted by Charlie. Lex flagged this draft.'}
      </p>
      {checks.lex?.rationale && <p className={styles.checksRewrite}>{checks.lex.rationale}</p>}

      {checks.lex && checks.lex.flags.length > 0 && (
        <ul className={styles.checksList}>
          {checks.lex.flags.map((flag, i) => (
            <li key={i}>
              &ldquo;{flag.quote}&rdquo;: {flag.issue}
            </li>
          ))}
        </ul>
      )}

      {checks.lex?.suggestedRewrite && (
        <>
          <p className={styles.checksHeading}>Lex&rsquo;s suggested wording</p>
          <p className={styles.checksRewrite}>{checks.lex.suggestedRewrite}</p>
        </>
      )}

      <p className={styles.checksHeading}>
        {checks.copyFlags.length === 0
          ? 'The copy check found nothing.'
          : `The copy check found ${checks.copyFlags.length} ${checks.copyFlags.length === 1 ? 'thing' : 'things'}:`}
      </p>
      {checks.copyFlags.length > 0 && (
        <ul className={styles.checksList}>
          {checks.copyFlags.map((flag) => (
            <li key={flag.rule}>
              {flag.rule}, in &ldquo;{flag.match}&rdquo;
            </li>
          ))}
        </ul>
      )}

      {checks.sources.length > 0 && (
        <>
          <p className={styles.checksHeading}>
            Drafted from {checks.sources.length - unread.length} of {checks.sources.length}{' '}
            {checks.sources.length === 1 ? 'source' : 'sources'}
          </p>
          <ul className={styles.checksList}>
            {checks.sources.map((source) => (
              <li key={source.url}>
                <a href={source.url} target="_blank" rel="noopener noreferrer">
                  {source.title ?? source.url}
                </a>
                {!source.read && ' (could not be read)'}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/**
 * How far a live template version has already reached.
 *
 * This is the number the review calendar was always for. `prepare_generations`
 * records it so that a template later found to be wrong can be traced to the
 * documents built from it, and reading it next to the review date is what turns
 * "due for re-reading" into "due, and forty packs depend on it".
 */
function Reach({
  reach,
}: {
  reach: NonNullable<QueueItem['reach']>;
}) {
  if (reach.packs === 0) {
    // Worth saying rather than hiding: a live template nobody has used is a
    // different situation from one in forty packs, and both inform how urgent
    // a re-read is.
    return <p className={styles.reach}>No packs built from this version yet.</p>;
  }

  return (
    <p className={styles.reach}>
      {reach.packs} {reach.packs === 1 ? 'pack' : 'packs'} built from this version, across{' '}
      {reach.accounts} {reach.accounts === 1 ? 'account' : 'accounts'}
      {reach.lastGeneratedAt ? `, most recently ${reach.lastGeneratedAt.slice(0, 10)}` : ''}.
    </p>
  );
}

function dueLabel(days: number | null, urgency: ReturnType<typeof reviewUrgency>): string {
  if (urgency === 'unscheduled') return 'No review date set';
  if (days === null) return 'No review date set';
  if (days < 0) return `${Math.abs(days)} days overdue`;
  if (days === 0) return 'Due today';
  return `Due in ${days} days`;
}

function ReviewForm({ item, onCancel }: { item: QueueItem; onCancel: () => void }) {
  const [notes, setNotes] = useState('');
  const [dueDate, setDueDate] = useState(defaultDueDate);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    startTransition(async () => {
      const result = await recordLexReview({
        kind: item.kind,
        id: item.id,
        notes,
        reviewDueDate: dueDate,
      });

      if (result.error) setError(result.error);
      else onCancel();
    });
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <label className={styles.label} htmlFor={`notes-${item.id}`}>
        What did you review, and what did you conclude?
      </label>
      <textarea
        id={`notes-${item.id}`}
        className={styles.textarea}
        rows={3}
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        placeholder="Read in full against the current position. No changes needed."
      />

      <label className={styles.label} htmlFor={`due-${item.id}`}>
        Read again by
      </label>
      <input
        id={`due-${item.id}`}
        type="date"
        className={styles.input}
        value={dueDate}
        onChange={(event) => setDueDate(event.target.value)}
      />
      <p className={styles.hint}>
        Set this per artefact. Anything referencing the digital asset platform transition will move
        repeatedly over the next eighteen months; the SIS-derived templates will not.
      </p>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <div className={styles.formActions}>
        <button type="submit" className={styles.primaryButton} disabled={pending}>
          {pending ? 'Publishing…' : 'Record review and publish'}
        </button>
        <button type="button" className={styles.ghostButton} onClick={onCancel} disabled={pending}>
          Cancel
        </button>
      </div>
    </form>
  );
}
