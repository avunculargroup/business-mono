'use client';

import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck, CalendarClock, PencilLine, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { recordLexReview } from '@/app/actions/complianceReviews';
import { createTemplateVersion, updateTemplateBody } from '@/app/actions/complianceEditing';
import { updateLibraryEntryBody } from '@/app/actions/clientLibrary';
import { updateGlossaryEntryBody } from '@/app/actions/clientGlossary';
import { updateLawEntryBody } from '@/app/actions/clientLaw';
import { BodyEditor } from './BodyEditor';
import { StandingForm, standingLabel, type LawEntryRow } from './LawEntries';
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
  /** A template draft whose slug has a live version: that version, which publishing replaces. */
  replacesVersion?: string;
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
  /** Law and rulings entries by id, for their standing, which has to be checked before publishing. */
  law?: Record<string, LawEntryRow>;
  /** The Setup tab: the profile, documents and the sections that feed the queue. */
  children?: React.ReactNode;
}

type Tab = 'review' | 'live' | 'setup';
type Mode = 'read' | 'review' | 'edit' | 'standing';
const TABS: readonly Tab[] = ['review', 'live', 'setup'];

/** The filter names, plural where the kind is a count of things. */
const KIND_LABEL: Record<ReviewableKind, string> = {
  template: 'Templates',
  library: 'Library',
  glossary: 'Glossary',
  law: 'Law and rulings',
  report: 'Reports',
};

/** A year out. A default, not a rule — the field is editable and required. */
function defaultDueDate(): string {
  const date = new Date();
  date.setUTCFullYear(date.getUTCFullYear() + 1);
  return date.toISOString().slice(0, 10);
}

const keyOf = (item: QueueItem) => `${item.kind}-${item.id}`;

/** True from HQ's tablet breakpoint up, where the reader sits beside the list. */
function useWide(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(min-width: 768px)');
    const update = () => setWide(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return wide;
}

/**
 * The review queue, the live list and the setup sections, as three tabs.
 *
 * The page used to be one long column with the queue at the bottom, under the
 * profile form and every glossary and law card — which on a phone meant
 * scrolling past the setup to reach the work. The queue is what gets opened
 * most, so it is the first tab, and the setup is one tap away rather than in
 * the way.
 */
export function ReviewQueue({ awaiting, live, glossary = {}, library = {}, reports = {}, law = {}, children }: Props) {
  const [tab, setTab] = useState<Tab>('review');

  // The tab is kept in the address, so a reload or the back button returns to it.
  useEffect(() => {
    const fromHash = window.location.hash.slice(1) as Tab;
    if (TABS.includes(fromHash)) setTab(fromHash);
  }, []);

  function choose(next: Tab) {
    setTab(next);
    window.history.replaceState(null, '', next === 'review' ? window.location.pathname : `#${next}`);
  }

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

  const tabs: Array<{ id: Tab; label: string; count?: number }> = [
    { id: 'review', label: 'Review', count: awaiting.length },
    { id: 'live', label: 'Live', count: live.length },
    { id: 'setup', label: 'Setup' },
  ];

  return (
    <div className={styles.tabsRoot}>
      <div className={styles.tabs} role="tablist" aria-label="Compliance">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`compliance-tab-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls={`compliance-panel-${item.id}`}
            className={`${styles.tab} ${tab === item.id ? styles.tabActive : ''}`}
            onClick={() => choose(item.id)}
          >
            {item.label}
            {item.count !== undefined && <span className={styles.tabCount}>{item.count}</span>}
          </button>
        ))}
      </div>

      {/* Panels stay mounted while hidden, so a half-written review note
          survives a look at another tab. */}
      <div
        role="tabpanel"
        id="compliance-panel-review"
        aria-labelledby="compliance-tab-review"
        hidden={tab !== 'review'}
      >
        <ReviewInbox
          items={awaiting}
          hasPreview={hasPreview}
          previewFor={previewFor}
          active={tab === 'review'}
          law={law}
        />
      </div>

      <div role="tabpanel" id="compliance-panel-live" aria-labelledby="compliance-tab-live" hidden={tab !== 'live'}>
        <LiveList items={live} hasPreview={hasPreview} previewFor={previewFor} />
      </div>

      <div role="tabpanel" id="compliance-panel-setup" aria-labelledby="compliance-tab-setup" hidden={tab !== 'setup'}>
        <div className={styles.setup}>{children}</div>
      </div>
    </div>
  );
}

interface ListProps {
  items: QueueItem[];
  hasPreview: (item: QueueItem) => boolean;
  previewFor: (item: QueueItem) => React.ReactNode;
}

function isFlagged(checks: DraftChecks | null | undefined): boolean {
  return Boolean(checks && (!checks.lex?.passes || checks.copyFlags.length > 0));
}

/**
 * Everything waiting for a reviewer, as a list and a reader.
 *
 * From the tablet breakpoint up the reader sits beside the list and opens on
 * the first entry. On a phone it opens full screen when an entry is tapped,
 * with the review controls fixed to the bottom, so an entry is read top to
 * bottom and published without hunting for the button. Publishing moves on to
 * the next entry.
 */
function ReviewInbox({
  items: allItems,
  hasPreview,
  previewFor,
  active,
  law,
}: ListProps & { active: boolean; law: Record<string, LawEntryRow> }) {
  const wide = useWide();
  const [filter, setFilter] = useState<ReviewableKind | 'all'>('all');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('read');
  // The position of the open entry, kept so that when publishing takes it out
  // of the list the reader moves to whatever now sits in its place.
  const lastIndex = useRef(0);
  const listRef = useRef<HTMLUListElement>(null);
  const router = useRouter();
  // Entries published from this page. They leave the list the moment the
  // publish succeeds, rather than when fresh data arrives. On 31 Dec a
  // template published from a phone stayed open with its publish button after
  // the database had made it live, because the page's data did not refresh,
  // which invites a second publish. router.refresh() asks for fresh data too.
  const [published, setPublished] = useState<ReadonlySet<string>>(() => new Set());
  const [notice, setNotice] = useState<string | null>(null);
  const items = allItems.filter((item) => !published.has(keyOf(item)));

  const kinds = (Object.keys(KIND_LABEL) as ReviewableKind[])
    .map((kind) => ({ kind, count: items.filter((item) => item.kind === kind).length }))
    .filter((entry) => entry.count > 0);
  const shown = filter === 'all' ? items : items.filter((item) => item.kind === filter);

  let index = selectedKey === null ? -1 : shown.findIndex((item) => keyOf(item) === selectedKey);
  if (selectedKey !== null && index === -1 && shown.length > 0) {
    // The open entry was just published. Its neighbour is next.
    index = Math.min(lastIndex.current, shown.length - 1);
  }
  if (index === -1 && wide && shown.length > 0) index = 0;
  const current = index >= 0 ? shown[index]! : null;
  if (index >= 0) lastIndex.current = index;

  // A phone shows the reader over the page; a filter that empties the list
  // leaves nothing to show, so the reader closes with it.
  const open = current !== null && (wide || selectedKey !== null);

  const select = useCallback((key: string | null) => {
    setSelectedKey(key);
    setMode('read');
  }, []);

  function onPublished(item: QueueItem) {
    setPublished((done) => new Set(done).add(keyOf(item)));
    setMode('read');
    setNotice(`Published ${item.title}. It's live in Minute now.`);
    router.refresh();
  }

  const close = useCallback(() => {
    const key = current ? keyOf(current) : null;
    select(null);
    // Back to the row that was open, so the place in the list is not lost.
    if (key) {
      requestAnimationFrame(() =>
        listRef.current?.querySelector<HTMLButtonElement>(`[data-key="${key}"]`)?.focus(),
      );
    }
  }, [current, select]);

  useEffect(() => {
    if (wide || !open || !active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [wide, open, active, close]);

  const noticeLine = notice && (
    <p className={styles.saved} role="status">
      {notice}
    </p>
  );

  if (items.length === 0) {
    return (
      <>
        {noticeLine}
        <p className={styles.empty}>Nothing is waiting. New templates and library entries land here as drafts.</p>
      </>
    );
  }

  return (
    <div className={styles.inbox}>
      <div className={styles.inboxList}>
        {!open && noticeLine}
        {kinds.length > 1 && (
          <div className={styles.filters} role="group" aria-label="Show">
            <button
              type="button"
              className={styles.filter}
              aria-pressed={filter === 'all'}
              onClick={() => {
                setFilter('all');
                select(null);
              }}
            >
              All <span className={styles.filterCount}>{items.length}</span>
            </button>
            {kinds.map(({ kind, count }) => (
              <button
                key={kind}
                type="button"
                className={styles.filter}
                aria-pressed={filter === kind}
                onClick={() => {
                  setFilter(kind);
                  select(null);
                }}
              >
                {KIND_LABEL[kind]} <span className={styles.filterCount}>{count}</span>
              </button>
            ))}
          </div>
        )}

        <ul className={styles.rows} ref={listRef}>
          {shown.map((item) => (
            <li key={keyOf(item)}>
              <button
                type="button"
                data-key={keyOf(item)}
                className={`${styles.row} ${current && keyOf(current) === keyOf(item) && open ? styles.rowActive : ''}`}
                aria-current={current && keyOf(current) === keyOf(item) && open ? 'true' : undefined}
                onClick={() => select(keyOf(item))}
              >
                <span className={styles.rowTitle}>{item.title}</span>
                <span className={styles.rowDetail}>
                  {item.detail} · {item.status.replace(/_/g, ' ')}
                  {isFlagged(item.checks) && <span className={styles.rowFlag}> · Flagged</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {current && (
        <Reader
          key={keyOf(current)}
          item={current}
          position={index + 1}
          total={shown.length}
          open={open}
          wide={wide}
          mode={mode}
          setMode={setMode}
          onClose={close}
          onPrevious={index > 0 ? () => select(keyOf(shown[index - 1]!)) : undefined}
          onNext={index < shown.length - 1 ? () => select(keyOf(shown[index + 1]!)) : undefined}
          preview={hasPreview(current) ? previewFor(current) : null}
          lawEntry={current.kind === 'law' ? law[current.id] : undefined}
          onPublished={onPublished}
          notice={noticeLine}
        />
      )}
    </div>
  );
}

function Reader({
  item,
  position,
  total,
  open,
  wide,
  mode,
  setMode,
  onClose,
  onPrevious,
  onNext,
  preview,
  lawEntry,
  onPublished,
  notice,
}: {
  item: QueueItem;
  position: number;
  total: number;
  open: boolean;
  wide: boolean;
  mode: Mode;
  setMode: (mode: Mode) => void;
  onClose: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
  preview: React.ReactNode;
  lawEntry?: LawEntryRow;
  onPublished: (item: QueueItem) => void;
  /** What was just published, said in the reader that has moved on from it. */
  notice?: React.ReactNode;
}) {
  // The database publishes a law entry only once its standing has been checked
  // against the source. Without this the reviewer met a bare "value isn't
  // allowed" after writing the review, with no way to tell what was missing.
  const needsStanding = lawEntry !== undefined && lawEntry.standingCheckedAt === null;
  const headingRef = useRef<HTMLHeadingElement>(null);

  // On a phone the reader covers the page, so focus goes into it.
  useEffect(() => {
    if (open && !wide) headingRef.current?.focus();
  }, [open, wide]);

  return (
    <section
      className={`${styles.reader} ${open ? styles.readerOpen : ''}`}
      aria-label={`${item.title}, ${position} of ${total}`}
    >
      <div className={styles.readerBar}>
        <button type="button" className={styles.readerBack} onClick={onClose}>
          <ChevronLeft size={18} strokeWidth={1.5} aria-hidden="true" />
          All entries
        </button>
        <span className={styles.readerPosition}>
          {position} of {total}
        </span>
        <span className={styles.readerSteps}>
          <button
            type="button"
            className={styles.iconButton}
            aria-label="Previous entry"
            title="Previous entry"
            onClick={onPrevious}
            disabled={!onPrevious}
          >
            <ChevronLeft size={18} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            className={styles.iconButton}
            aria-label="Next entry"
            title="Next entry"
            onClick={onNext}
            disabled={!onNext}
          >
            <ChevronRight size={18} strokeWidth={1.5} />
          </button>
        </span>
      </div>

      <div className={styles.readerBody}>
        {notice}
        <h3 className={styles.readerTitle} ref={headingRef} tabIndex={-1}>
          {item.title}
        </h3>
        <p className={styles.cardDetail}>
          {item.detail} · {item.status.replace(/_/g, ' ')}
          {item.replacesVersion ? ` · replaces v${item.replacesVersion}` : ''}
        </p>
        <p className={styles.cardDetail}>
          <code className={styles.slug}>{item.slug}</code>
        </p>

        {lawEntry && (
          <p className={needsStanding ? styles.blocked : styles.cardDetail}>
            Standing: {standingLabel(lawEntry.kind, lawEntry.standing)}
            {lawEntry.standingCheckedAt
              ? `, checked ${lawEntry.standingCheckedAt.slice(0, 10)}.`
              : '. Not checked yet. Minute publishes it only once you have checked its standing against the source.'}
          </p>
        )}

        {item.checks && (
          <details className={styles.checksDisclosure} open={isFlagged(item.checks)}>
            <summary className={styles.checksSummary}>What Lex and the copy check found</summary>
            <DraftChecksPanel checks={item.checks} />
          </details>
        )}

        {/* A glossary, library or report entry reads as Minute shows it. A
            template or a law entry has no such preview, so its source is shown
            instead, which is still more than the title the queue used to show. */}
        {mode !== 'edit' && (preview ?? (item.body !== undefined && (
          <pre className={`${styles.preview} ${styles.previewFull}`}>{item.body}</pre>
        )))}

        {mode === 'edit' && item.body !== undefined && (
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
      </div>

      <div className={styles.readerFooter}>
        {mode === 'standing' && lawEntry ? (
          <StandingForm entry={lawEntry} onDone={() => setMode('read')} />
        ) : mode === 'review' ? (
          <ReviewForm item={item} onCancel={() => setMode('read')} onPublished={() => onPublished(item)} />
        ) : (
          <div className={styles.readerActions}>
            {/* Every kind with a body. An earlier pass excluded library entries
                on the grounds that prose has no parser to validate against —
                which is a reason the editor checks less, not a reason to
                withhold one, and it left the library uneditable. */}
            {item.body !== undefined && (
              <button
                type="button"
                className={styles.ghostButton}
                onClick={() => setMode(mode === 'edit' ? 'read' : 'edit')}
              >
                <PencilLine size={16} strokeWidth={1.5} />
                {mode === 'edit' ? 'Close editor' : 'Edit'}
              </button>
            )}
            {needsStanding ? (
              <button
                type="button"
                className={`${styles.primaryButton} ${styles.grow}`}
                onClick={() => setMode('standing')}
              >
                <RefreshCw size={16} strokeWidth={1.5} />
                Check standing
              </button>
            ) : (
              <button
                type="button"
                className={`${styles.primaryButton} ${styles.grow}`}
                onClick={() => setMode('review')}
              >
                <ShieldCheck size={16} strokeWidth={1.5} />
                Review and publish
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/** Live rows, and when each is due to be read again. */
function LiveList({ items, hasPreview, previewFor }: ListProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [readingId, setReadingId] = useState<string | null>(null);
  const toggleReading = (key: string) => setReadingId((current) => (current === key ? null : key));

  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>Live, and due to be read again</h2>

      {items.length === 0 ? (
        <p className={styles.empty}>Nothing is live yet.</p>
      ) : (
        <ul className={styles.list}>
          {items.map((item) => {
            const days = daysUntilReview(item.reviewDueDate);
            const urgency = reviewUrgency(days);

            return (
              <li key={keyOf(item)} className={styles.card}>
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
                      reading={readingId === keyOf(item)}
                      onToggle={() => toggleReading(keyOf(item))}
                    />
                    {readingId === keyOf(item) && previewFor(item)}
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

function ReviewForm({
  item,
  onCancel,
  onPublished,
}: {
  item: QueueItem;
  onCancel: () => void;
  onPublished: () => void;
}) {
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
      else onPublished();
    });
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      {item.replacesVersion && (
        <p className={styles.hint}>
          Publishing replaces version {item.replacesVersion}, which is live now. Packs already built from it
          keep their wording.
        </p>
      )}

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
