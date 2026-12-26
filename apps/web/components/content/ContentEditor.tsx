'use client';

import { useLayoutEffect, useOptimistic, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronDown } from 'lucide-react';
import { Button } from '@platform/ui/Button';
import { AutoGrowTextarea } from '@platform/ui/AutoGrowTextarea';
import { useToast } from '@platform/ui/ToastProvider';
import { DEFAULT_TIMEZONE } from '@platform/shared';
import type { ContentDetail, DraftFeedbackEntry, ThreadSegment } from '@platform/data';
import type { ContentStatus } from '@platform/shared';
import { DraftFeedback } from './DraftFeedback';
import {
  updateContentStatus,
  updateContentBody,
  scheduleContent,
  postContentNow,
  unscheduleContent,
  markContentPosted,
} from '@/app/actions/content';
import { accountOwner, platformLabel } from '@/lib/content/accountOwner';
import { canActOn, ownerFirstName } from '@/lib/content/ownership';
import { foldIndex } from '@/lib/content/fold';
import { formatDate } from '@/lib/utils';
import styles from './ContentEditor.module.css';

/**
 * Everything is a draft until it is scheduled, published or archived. The
 * only plain status move left is starting an idea; scheduling, marking posted
 * and unscheduling are the sign-off and go through their own actions.
 */
const statusFlow: Record<string, { next: ContentStatus; label: string }> = {
  idea: { next: 'draft', label: 'Start draft' },
};

const MARKDOWN_PATTERN = /(\*\*|__|^#{1,6}\s|\[.+\]\(.+\))/m;

/** Must agree with the server guard in `updateContentBody`. A scheduled post is read-only. */
const EDITABLE_STATUSES = new Set<ContentStatus>(['idea', 'draft']);

const LEX_LABELS: Record<string, string> = {
  pending: 'checking',
  cleared: 'cleared',
  flagged: 'flagged',
  overridden: 'overridden',
};

/** Format an ISO timestamp as a local datetime-local input value. */
function toDatetimeLocal(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "30 Nov, 06:40" in Melbourne, 24-hour, the same on server and client. */
function formatStamp(iso: string): string {
  return new Date(iso).toLocaleString('en-AU', {
    timeZone: DEFAULT_TIMEZONE,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
}

/** Up to two initials from the owner's words, skipping dashes and symbols. */
function initials(name: string): string {
  return (name.match(/\p{L}[\p{L}'’]*/gu) ?? [])
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

function draftedBy(source: string | null): string {
  if (!source || source === 'charlie') return 'Drafted by Charlie';
  if (source === 'manual') return 'Written by hand';
  return `Drafted by ${source.charAt(0).toUpperCase()}${source.slice(1).replace(/_/g, ' ')}`;
}

/** One variant tab: the draft itself or another of its story's drafts. */
export interface EditorVariant {
  slug: string;
  label: string;
  href: string;
}

interface ContentEditorProps {
  item: ContentDetail;
  threadSegments: ThreadSegment[];
  priorFeedback?: DraftFeedbackEntry[];
  maxChars?: number | null;
  /** The image slot's controls, rendered by the page (it needs signed URLs and the canon). */
  imageSlot?: React.ReactNode;
  /** The selected image, drawn in the post card under the copy. */
  imagePreview?: { url: string; alt: string } | null;
  /** Every variant of the story, this one included. Tabs show only with two or more. */
  variants?: EditorVariant[];
  /** Where to go once the draft is archived. Omitted, the editor stays on it. */
  afterArchiveHref?: string;
  /** The signed-in team member. Only the owner of an owned post gets its controls. */
  currentUserId?: string | null;
}

/**
 * A side-column section. On desktop it is a labelled block, always open; on a
 * phone it is a 48px disclosure row, closed until tapped. Both headers are in
 * the markup and CSS shows one, so the first paint is right at either width.
 */
function SideSection({
  id,
  title,
  summary,
  showTitleOnDesktop = true,
  children,
}: {
  id: string;
  title: string;
  summary: string;
  showTitleOnDesktop?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <section className={styles.sideSection} data-open={open || undefined} aria-label={title}>
      {showTitleOnDesktop && <h3 className={styles.sideTitle}>{title}</h3>}
      <button
        type="button"
        className={styles.disclosure}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
      >
        <span>{title}</span>
        <span className={styles.disclosureSummary}>
          {summary}
          <ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" className={styles.chevron} />
        </span>
      </button>
      <div id={id} className={styles.sideBody}>
        {children}
      </div>
    </section>
  );
}

export function ContentEditor({
  item,
  threadSegments,
  priorFeedback = [],
  maxChars = null,
  imageSlot,
  imagePreview = null,
  variants = [],
  afterArchiveHref,
  currentUserId = null,
}: ContentEditorProps) {
  const router = useRouter();
  const [body, setBody] = useState(item.body || '');
  const [savedBody, setSavedBody] = useState(item.body || '');
  const [scheduleAt, setScheduleAt] = useState(toDatetimeLocal(item.scheduledFor));
  const [isPending, startTransition] = useTransition();
  const [optimisticStatus, setOptimisticStatus] = useOptimistic(item.status);
  const { success, error } = useToast();

  const fullText = item.isThread ? threadSegments.map((s) => s.body).join(' ') : body;
  const wordCount = fullText.trim() ? fullText.trim().split(/\s+/).length : 0;
  const charCount = fullText.length;
  const copyText = item.isThread ? threadSegments.map((s, i) => `${i + 1}/ ${s.body}`).join('\n\n') : body;

  const isLinkedIn = item.type === 'linkedin';
  // The owner, or anyone on a shared post (no account, or the company's). A
  // non-owner reads and copies; their controls are hidden, not disabled.
  const canAct = canActOn({ ownerId: item.ownerTeamMemberId, userId: currentUserId });
  const ownerFirst = ownerFirstName(item.ownerName);
  const isDirty = !item.isThread && body !== savedBody;
  const isEditable = canAct && !item.isThread && EDITABLE_STATUSES.has(optimisticStatus);
  const overLimit = maxChars !== null && !item.isThread && body.length > maxChars;
  const hasMarkdown = isLinkedIn && !item.isThread && MARKDOWN_PATTERN.test(body);
  const isArchived = optimisticStatus === 'archived';
  const isScheduled = optimisticStatus === 'scheduled';
  const isPublished = optimisticStatus === 'published';
  // LinkedIn drafts move to scheduled through the schedule panel, which is the
  // sign-off; the publish poller takes them to published.
  const canSchedule = canAct && isLinkedIn && (optimisticStatus === 'draft' || isScheduled);
  // Everything else is published by hand and recorded with Mark posted.
  const canMarkPosted = canAct && !isLinkedIn && optimisticStatus === 'draft';

  const nextStep = canAct ? statusFlow[optimisticStatus] : undefined;

  // ── The LinkedIn fold, measured, never inserted. A hidden mirror with the
  // textarea's exact typography holds the text up to the cut; the marker at its
  // end sits on the line the feed folds after, and the rule is drawn under it.
  const cut = isLinkedIn && !item.isThread ? foldIndex(body) : null;
  const wrapRef = useRef<HTMLDivElement>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);
  const markerRef = useRef<HTMLSpanElement>(null);
  const [foldTop, setFoldTop] = useState<number | null>(null);
  const [wrapWidth, setWrapWidth] = useState(0);

  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => setWrapWidth(entry.contentRect.width));
    observer.observe(wrap);
    return () => observer.disconnect();
  }, []);

  // Web fonts can land after the first measurement and move every line break.
  const [fontsTick, setFontsTick] = useState(0);
  useLayoutEffect(() => {
    let cancelled = false;
    document.fonts?.ready.then(() => {
      if (!cancelled) setFontsTick((t) => t + 1);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useLayoutEffect(() => {
    const marker = markerRef.current;
    const mirror = mirrorRef.current;
    if (cut === null || !marker || !mirror) {
      setFoldTop(null);
      return;
    }
    const lineHeight = parseFloat(getComputedStyle(mirror).lineHeight) || 24;
    setFoldTop(marker.offsetTop + lineHeight);
  }, [cut, body, wrapWidth, fontsTick]);

  const account = item.accountName ? accountOwner(item.accountName) : null;
  const platform = platformLabel(item.platform, item.type);
  const lex = item.complianceStatus ? (LEX_LABELS[item.complianceStatus] ?? item.complianceStatus) : null;

  const run = (fn: () => Promise<{ error?: string } | undefined | void>, onDone: () => void) => {
    startTransition(async () => {
      const result = await fn();
      if (result && 'error' in result && result.error) error(result.error);
      else onDone();
    });
  };

  const handleAdvance = () => {
    if (!nextStep) return;
    run(
      async () => {
        setOptimisticStatus(nextStep.next);
        return updateContentStatus(item.id, nextStep.next);
      },
      () => success(`Moved to ${nextStep.next}`),
    );
  };

  const handleMarkPosted = () => {
    run(
      async () => {
        setOptimisticStatus('published');
        return markContentPosted(item.id);
      },
      () => success('Marked posted'),
    );
  };

  const handleUnschedule = () => {
    run(
      async () => {
        setOptimisticStatus('draft');
        return unscheduleContent(item.id);
      },
      () => success('Moved back to drafts'),
    );
  };

  const handleArchive = () => {
    run(
      async () => {
        setOptimisticStatus('archived');
        return updateContentStatus(item.id, 'archived');
      },
      () => {
        success('Archived');
        if (afterArchiveHref) router.push(afterArchiveHref);
      },
    );
  };

  const handleRestore = () => {
    run(
      async () => {
        setOptimisticStatus('draft');
        return updateContentStatus(item.id, 'draft');
      },
      () => success('Restored to drafts'),
    );
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(copyText);
      success('Copied to clipboard.');
    } catch {
      error('Could not copy — select the text and copy manually.');
    }
  };

  const handleSave = () => {
    run(
      () => updateContentBody(item.id, { body }),
      () => {
        setSavedBody(body);
        success('Draft saved');
      },
    );
  };

  const handleSchedule = () => {
    if (!scheduleAt) {
      error('Pick a date and time first.');
      return;
    }
    run(
      () => scheduleContent(item.id, new Date(scheduleAt).toISOString()),
      () => {
        setOptimisticStatus('scheduled');
        success('Post scheduled');
      },
    );
  };

  const handlePostNow = () => {
    if (!window.confirm('Post to LinkedIn now? It will publish within a minute.')) return;
    run(
      () => postContentNow(item.id),
      () => {
        setOptimisticStatus('scheduled');
        success('Publishing — the post will go live within a minute');
      },
    );
  };

  const primary = !canAct
    ? null
    : isArchived
      ? { label: 'Restore', onClick: handleRestore }
      : canMarkPosted
        ? { label: 'Mark posted', onClick: handleMarkPosted }
        : nextStep
          ? { label: nextStep.label, onClick: handleAdvance }
          : null;

  // One set of actions. CSS places it top right on desktop and as a sticky
  // bar at the foot of the screen on a phone, so nothing is rendered twice.
  const actions = (
    <div className={styles.actions} role="group" aria-label="Draft actions">
      {canAct && !isArchived && !isPublished && (
        <Button variant="secondary" size="sm" onClick={handleArchive} disabled={isPending}>
          Archive
        </Button>
      )}
      {canAct && isScheduled && (
        <Button variant="secondary" size="sm" onClick={handleUnschedule} disabled={isPending}>
          Unschedule
        </Button>
      )}
      <Button variant="secondary" size="sm" onClick={handleCopy}>
        {/* One child, so the button's flex gap does not split the words. */}
        <span>
          Copy<span className={styles.copyWord}> text</span>
        </span>
      </Button>
      {primary && (
        <Button variant="primary" size="sm" onClick={primary.onClick} loading={isPending} className={styles.primary}>
          {primary.label}
        </Button>
      )}
    </div>
  );

  const notes: Array<{
    key: string;
    text: React.ReactNode;
    tone: 'warning' | 'quiet';
  }> = [];
  if (overLimit) {
    notes.push({
      key: 'limit',
      tone: 'warning',
      text: (
        <>
          Over {platform}&rsquo;s {maxChars}-character limit — it cannot be published until shortened.
        </>
      ),
    });
  }
  if (hasMarkdown) {
    notes.push({
      key: 'markdown',
      tone: 'warning',
      text: 'Markdown does not render on LinkedIn — asterisks, headings, and link syntax post as literal characters. Line breaks are kept.',
    });
  }
  if (item.complianceStatus === 'flagged' && item.complianceRationale) {
    notes.push({
      key: 'lex',
      tone: 'warning',
      text: <>Lex flagged this: {item.complianceRationale}</>,
    });
  }
  if (item.publishError && optimisticStatus !== 'published') {
    notes.push({
      key: 'publish',
      tone: 'warning',
      text: <>Publish error: {item.publishError}</>,
    });
  }

  const showSchedule = canSchedule || item.scheduledFor !== null;
  const signedOff = item.approvedBy
    ? { name: item.approvedByName ?? 'a director', at: item.approvedAt }
    : null;
  const scheduleSummary = item.scheduledFor ? formatStamp(item.scheduledFor) : 'Not set';
  const imageSummary = item.image ? (item.image.altText ? 'Ready' : 'No alt text') : 'None';
  const feedbackSummary = priorFeedback.length > 0 ? `${priorFeedback.length} left` : 'None yet';

  return (
    <article className={styles.editor} aria-labelledby={`draft-title-${item.id}`}>
      <div className={styles.layout}>
        <header className={styles.head}>
          <div className={styles.headText}>
            <h2 id={`draft-title-${item.id}`} className={styles.title}>
              {item.title || 'Untitled'}
            </h2>
            <p className={styles.meta}>
              {draftedBy(item.source)} · <span className={styles.mono}>{formatStamp(item.createdAt)}</span>
              {lex && <> · Lex: {lex}</>}
              {isArchived && <> · Archived</>}
              {signedOff && (
                <>
                  {' '}
                  · Signed off by {signedOff.name}
                  {signedOff.at && (
                    <>
                      {' '}
                      · <span className={styles.mono}>{formatStamp(signedOff.at)}</span>
                    </>
                  )}
                </>
              )}
            </p>
            {!canAct && (
              <p className={styles.ownerNote}>
                {ownerFirst}&rsquo;s post. You can read and copy it; only {ownerFirst} can edit or schedule it.
              </p>
            )}
          </div>
        </header>
        {actions}

        {variants.length > 1 && (
          <nav className={styles.variants} aria-label="Variant">
            {variants.map((v) => (
              <Link
                key={v.slug}
                href={v.href}
                className={styles.variant}
                aria-current={v.slug === item.slug ? 'page' : undefined}
                scroll={false}
              >
                {v.label}
              </Link>
            ))}
          </nav>
        )}

        <div className={styles.body}>
          <div className={styles.main}>
            <div className={styles.post}>
              <div className={styles.postHead}>
                <span className={styles.avatar} aria-hidden="true">
                  {account ? initials(account) : '—'}
                </span>
                <span className={styles.postWho}>
                  <span className={styles.postAccount}>{account ?? 'No account'}</span>
                  <span className={styles.postPlatform}>{platform}</span>
                </span>
              </div>

              {item.isThread ? (
                <ol className={styles.segments}>
                  {threadSegments.map((segment, i) => (
                    <li key={segment.id} className={styles.segment}>
                      <span className={styles.segmentNo}>{i + 1}/</span>
                      <p className={styles.segmentBody}>{segment.body}</p>
                    </li>
                  ))}
                </ol>
              ) : (
                <div ref={wrapRef} className={styles.textWrap}>
                  <AutoGrowTextarea
                    className={styles.textarea}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder="Start writing..."
                    aria-label="Post text"
                    readOnly={!isEditable}
                  />
                  {cut !== null && (
                    <>
                      <div ref={mirrorRef} className={styles.mirror} aria-hidden="true">
                        {body.slice(0, cut)}
                        <span ref={markerRef}>{'​'}</span>
                      </div>
                      <div
                        className={styles.fold}
                        style={foldTop === null ? { visibility: 'hidden' } : { top: foldTop }}
                        aria-hidden="true"
                      >
                        <span className={styles.foldLabel}>see more</span>
                      </div>
                    </>
                  )}
                </div>
              )}

              {imagePreview && (
                // Signed, short-lived storage URL: next/image would cache it past expiry.
                // eslint-disable-next-line @next/next/no-img-element
                <img className={styles.postImage} src={imagePreview.url} alt={imagePreview.alt} />
              )}
            </div>

            <div className={styles.counts}>
              <span className={overLimit ? styles.overLimit : undefined}>
                {wordCount} words · {charCount}
                {maxChars !== null && !item.isThread ? ` / ${maxChars}` : ''} chars
                {item.isThread ? ` · ${threadSegments.length} posts` : ''}
                {cut !== null ? ` · folds at ${cut}` : ''}
              </span>
              {!item.isThread && (
                <span className={styles.saveState}>
                  {isDirty ? (
                    <Button variant="primary" size="sm" onClick={handleSave} loading={isPending}>
                      Save
                    </Button>
                  ) : (
                    'Saved'
                  )}
                </span>
              )}
            </div>

            {notes.length > 0 && (
              <ul className={styles.notes}>
                {notes.map((n) => (
                  <li key={n.key} className={n.tone === 'warning' ? styles.warning : styles.quietNote}>
                    {n.text}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <aside className={styles.side} aria-label="Draft settings">
            {showSchedule && (
              <SideSection id={`schedule-${item.id}`} title="Schedule" summary={scheduleSummary}>
                {canSchedule ? (
                  <div className={styles.schedulePanel}>
                    <label className={styles.scheduleLabel}>
                      {isScheduled ? 'Reschedule to LinkedIn' : 'Schedule to LinkedIn'}
                      <span className={styles.datetimeField}>
                        <input
                          type="datetime-local"
                          className={styles.datetimeInput}
                          value={scheduleAt}
                          onChange={(e) => setScheduleAt(e.target.value)}
                        />
                        {/* iOS draws an empty date field as a blank box; say what it is for. */}
                        {!scheduleAt && (
                          <span className={styles.datetimePlaceholder} aria-hidden="true">
                            Pick a date and time
                          </span>
                        )}
                      </span>
                    </label>
                    <div className={styles.scheduleActions}>
                      <Button variant="primary" size="sm" onClick={handleSchedule} loading={isPending}>
                        {isScheduled ? 'Reschedule' : 'Schedule'}
                      </Button>
                      <Button variant="secondary" size="sm" onClick={handlePostNow} loading={isPending}>
                        Post now
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className={styles.sideText}>{item.scheduledFor ? formatDate(item.scheduledFor) : 'Not set'}</p>
                )}
              </SideSection>
            )}

            {canAct && imageSlot && (
              <SideSection
                id={`image-${item.id}`}
                title="Image and alt text"
                summary={imageSummary}
                showTitleOnDesktop={false}
              >
                {imageSlot}
              </SideSection>
            )}

            {canAct && item.socialAccountId && (
              <SideSection id={`feedback-${item.id}`} title="Feedback for Charlie" summary={feedbackSummary}>
                <DraftFeedback contentItemId={item.id} priorFeedback={priorFeedback} />
              </SideSection>
            )}
          </aside>
        </div>
      </div>
    </article>
  );
}
