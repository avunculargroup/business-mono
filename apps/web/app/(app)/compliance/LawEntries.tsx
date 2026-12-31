'use client';

import { useState, useTransition } from 'react';
import { ExternalLink, Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  addLawSource,
  createLawEntry,
  recordStandingCheck,
  removeLawSource,
} from '@/app/actions/clientLaw';
import styles from './compliance.module.css';

export interface LawSourceRow {
  id: string;
  title: string;
  url: string;
  sourceName: string;
  isPrimary: boolean;
}

export interface LawEntryRow {
  id: string;
  slug: string;
  kind: 'legislation' | 'ruling' | 'case';
  title: string;
  citation: string;
  standing: string;
  standingNote: string | null;
  standingCheckedAt: string | null;
  standingCheckDue: string | null;
  clientType: string;
  status: string;
  sources: LawSourceRow[];
}

type Result = { error?: string; success?: boolean };
type Kind = LawEntryRow['kind'];

const KIND_LABEL: Record<Kind, string> = { legislation: 'Legislation', ruling: 'Ruling', case: 'Case' };

const STANDINGS: Record<Kind, Array<[string, string]>> = {
  legislation: [
    ['in_force', 'In force'],
    ['not_yet_in_force', 'Not yet in force'],
    ['repealed', 'Repealed'],
  ],
  ruling: [
    ['current', 'Current'],
    ['under_appeal', 'Under appeal'],
    ['overturned', 'Overturned'],
    ['withdrawn', 'Withdrawn'],
    ['superseded', 'Superseded'],
  ],
  case: [
    ['current', 'Current'],
    ['under_appeal', 'Under appeal'],
    ['overturned', 'Overturned'],
    ['withdrawn', 'Withdrawn'],
    ['superseded', 'Superseded'],
  ],
};

export function standingLabel(kind: Kind, standing: string): string {
  return STANDINGS[kind].find(([value]) => value === standing)?.[1] ?? standing.replace(/_/g, ' ');
}

/** Whether a standing check is due by `today` (`YYYY-MM-DD`). */
export function checkIsDue(entry: Pick<LawEntryRow, 'standingCheckDue' | 'status'>, today: string): boolean {
  return entry.status !== 'archived' && entry.standingCheckDue !== null && entry.standingCheckDue <= today;
}

/**
 * Minute's law and rulings, added by hand.
 *
 * Entries publish through the review queue below, like glossary entries. Each
 * needs a primary source on an official site before it can publish, which the
 * database checks. The standing is checked here, on a published entry too,
 * because a judgment can be appealed after the entry was reviewed.
 */
export function LawEntries({ entries, today }: { entries: LawEntryRow[]; today: string }) {
  const [adding, setAdding] = useState(false);
  const due = entries.filter((entry) => checkIsDue(entry, today));

  return (
    <>
      {due.length > 0 && (
        <p className={styles.overdue} role="status">
          {due.length === 1
            ? `The standing of ${due[0]!.title} is due for a check.`
            : `${due.length} entries are due for a standing check.`}
        </p>
      )}

      <button type="button" className={styles.primaryButton} onClick={() => setAdding((open) => !open)}>
        <Plus size={16} strokeWidth={1.5} />
        {adding ? 'Cancel' : 'New entry'}
      </button>

      {adding && <EntryForm onDone={() => setAdding(false)} />}

      {entries.length === 0 ? (
        <p className={styles.empty}>No law and rulings entries yet.</p>
      ) : (
        <ul className={styles.list}>
          {entries.map((entry) => (
            <EntryCard key={entry.id} entry={entry} due={checkIsDue(entry, today)} />
          ))}
        </ul>
      )}
    </>
  );
}

function EntryCard({ entry, due }: { entry: LawEntryRow; due: boolean }) {
  const [addingSource, setAddingSource] = useState(false);
  const [checking, setChecking] = useState(false);
  const hasPrimary = entry.sources.some((source) => source.isPrimary);

  return (
    <li className={styles.card}>
      <div className={styles.cardHead}>
        <div>
          <h3 className={styles.cardTitle}>{entry.title}</h3>
          <p className={styles.cardDetail}>
            <code className={styles.slug}>{entry.slug}</code> · {KIND_LABEL[entry.kind]} · {entry.citation} ·
            {' '}
            {entry.clientType === 'both' ? 'both editions' : entry.clientType}
          </p>
          <p className={due ? styles.overdue : styles.hint}>
            {standingLabel(entry.kind, entry.standing)}
            {entry.standingNote ? `: ${entry.standingNote}` : ''}
            {entry.standingCheckedAt ? ` · checked ${entry.standingCheckedAt.slice(0, 10)}` : ' · never checked'}
            {entry.standingCheckDue ? ` · next check ${entry.standingCheckDue}` : ''}
          </p>
        </div>
        <span className={styles.statusBadge}>{entry.status.replace(/_/g, ' ')}</span>
      </div>

      {entry.sources.length === 0 ? (
        <p className={styles.empty}>No sources yet. Add the primary source before sending this for review.</p>
      ) : (
        <ul className={styles.entryList}>
          {entry.sources.map((source) => (
            <SourceRow key={source.id} source={source} />
          ))}
        </ul>
      )}
      {entry.sources.length > 0 && !hasPrimary && (
        <p className={styles.hint}>None of these is marked primary, so this entry cannot publish yet.</p>
      )}

      {addingSource && <SourceForm entryId={entry.id} onDone={() => setAddingSource(false)} />}
      {checking && <StandingForm entry={entry} onDone={() => setChecking(false)} />}

      {!addingSource && !checking && (
        <div className={styles.formActions}>
          <button type="button" className={styles.ghostButton} onClick={() => setChecking(true)}>
            <RefreshCw size={16} strokeWidth={1.5} />
            Check standing
          </button>
          <button type="button" className={styles.ghostButton} onClick={() => setAddingSource(true)}>
            <Plus size={16} strokeWidth={1.5} />
            Add a source
          </button>
        </div>
      )}
    </li>
  );
}

function SourceRow({ source }: { source: LawSourceRow }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function remove() {
    setError(null);
    startTransition(async () => {
      const result: Result = await removeLawSource(source.id);
      if (result.error) setError(result.error);
    });
  }

  return (
    <li className={styles.entryRow}>
      <span>
        <a href={source.url} target="_blank" rel="noreferrer noopener">
          {source.title} <ExternalLink size={12} strokeWidth={1.5} aria-hidden="true" />
        </a>
        <br />
        <span className={styles.hint}>
          {source.isPrimary ? 'Primary · ' : ''}
          {source.sourceName}
        </span>
        {error && (
          <span className={styles.error} role="alert">
            {error}
          </span>
        )}
      </span>
      <button type="button" className={styles.ghostButton} disabled={pending} onClick={remove}>
        <Trash2 size={16} strokeWidth={1.5} />
        Remove
      </button>
    </li>
  );
}

function SourceForm({ entryId, onDone }: { entryId: string; onDone: () => void }) {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [sourceName, setSourceName] = useState('');
  const [isPrimary, setIsPrimary] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await addLawSource({ entryId, title, url, sourceName, isPrimary });
      if (result.error) setError(result.error);
      else onDone();
    });
  }

  const id = (name: string) => `law-source-${name}-${entryId}`;

  return (
    <form className={styles.form} onSubmit={submit}>
      <label className={styles.label} htmlFor={id('title')}>
        Title, as the page writes it
      </label>
      <input id={id('title')} className={styles.textarea} value={title} onChange={(e) => setTitle(e.target.value)} />

      <label className={styles.label} htmlFor={id('url')}>
        Link
      </label>
      <input id={id('url')} className={styles.textarea} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />

      <label className={styles.label} htmlFor={id('source')}>
        Published by
      </label>
      <input
        id={id('source')}
        className={styles.textarea}
        value={sourceName}
        onChange={(e) => setSourceName(e.target.value)}
        placeholder="High Court of Australia"
      />

      <label className={styles.label}>
        <input type="checkbox" checked={isPrimary} onChange={(e) => setIsPrimary(e.target.checked)} /> This is the
        judgment, ruling or Act itself
      </label>
      <p className={styles.hint}>
        Only official sites are accepted: the courts, the tribunal, the ATO and the other regulators, AustLII and the
        legislation registers.
      </p>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <button type="submit" className={styles.primaryButton} disabled={pending}>
        {pending ? 'Adding…' : 'Add source'}
      </button>
    </form>
  );
}

export function StandingForm({ entry, onDone }: { entry: LawEntryRow; onDone: () => void }) {
  const [standing, setStanding] = useState(entry.standing);
  const [standingNote, setStandingNote] = useState(entry.standingNote ?? '');
  const [historyNote, setHistoryNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const moved = standing !== entry.standing;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await recordStandingCheck({ id: entry.id, standing, standingNote, historyNote });
      if (result.error) setError(result.error);
      else onDone();
    });
  }

  const id = (name: string) => `law-standing-${name}-${entry.id}`;

  return (
    <form className={styles.form} onSubmit={submit}>
      <p className={styles.hint}>
        Open the primary source and the court or ATO’s own pages, then record what they show today.
      </p>
      <label className={styles.label} htmlFor={id('standing')}>
        Standing
      </label>
      <select id={id('standing')} className={styles.input} value={standing} onChange={(e) => setStanding(e.target.value)}>
        {STANDINGS[entry.kind].map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>

      <label className={styles.label} htmlFor={id('note')}>
        Note shown with the standing
      </label>
      <input
        id={id('note')}
        className={styles.textarea}
        value={standingNote}
        onChange={(e) => setStandingNote(e.target.value)}
        placeholder="Penalty appeal heard 19 Nov 2026, judgment reserved"
      />

      {moved && (
        <>
          <label className={styles.label} htmlFor={id('history')}>
            What changed, for the history
          </label>
          <input
            id={id('history')}
            className={styles.textarea}
            value={historyNote}
            onChange={(e) => setHistoryNote(e.target.value)}
          />
        </>
      )}

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <div className={styles.formActions}>
        <button type="submit" className={styles.primaryButton} disabled={pending}>
          {pending ? 'Saving…' : 'Record check'}
        </button>
        <button type="button" className={styles.ghostButton} onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function EntryForm({ onDone }: { onDone: () => void }) {
  const [fields, setFields] = useState({
    slug: '',
    kind: 'case' as Kind,
    title: '',
    citation: '',
    authority: '',
    datedOn: '',
    summary: '',
    body: '',
    stillOpen: '',
    standing: 'current',
    standingNote: '',
    compilation: '',
    inForceFrom: '',
    clientType: 'both' as 'both' | 'corporate' | 'smsf',
    aliases: '',
    relatedSlugs: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const set = (name: keyof typeof fields) => (event: { target: { value: string } }) =>
    setFields((current) => ({ ...current, [name]: event.target.value }));

  function setKind(kind: Kind) {
    setFields((current) => ({ ...current, kind, standing: STANDINGS[kind][0]![0] }));
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await createLawEntry(fields);
      if (result.error) setError(result.error);
      else onDone();
    });
  }

  return (
    <form className={styles.card} onSubmit={submit}>
      <label className={styles.label} htmlFor="law-kind">
        Kind
      </label>
      <select id="law-kind" className={styles.input} value={fields.kind} onChange={(e) => setKind(e.target.value as Kind)}>
        <option value="legislation">Legislation</option>
        <option value="ruling">Ruling</option>
        <option value="case">Case</option>
      </select>

      <label className={styles.label} htmlFor="law-title">
        Title, as the source writes it
      </label>
      <input id="law-title" className={styles.textarea} value={fields.title} onChange={set('title')} />

      <label className={styles.label} htmlFor="law-slug">
        Slug
      </label>
      <input id="law-slug" className={styles.input} value={fields.slug} onChange={set('slug')} placeholder="asic-v-web3-ventures" />

      <label className={styles.label} htmlFor="law-citation">
        Citation
      </label>
      <input id="law-citation" className={styles.input} value={fields.citation} onChange={set('citation')} placeholder="[2026] HCA 21" />

      <label className={styles.label} htmlFor="law-authority">
        Made by
      </label>
      <input
        id="law-authority"
        className={styles.textarea}
        value={fields.authority}
        onChange={set('authority')}
        placeholder="High Court of Australia"
      />

      <label className={styles.label} htmlFor="law-dated">
        {fields.kind === 'legislation' ? 'Assented to' : fields.kind === 'ruling' ? 'Issued' : 'Decided'}, YYYY-MM-DD
      </label>
      <input id="law-dated" className={styles.input} value={fields.datedOn} onChange={set('datedOn')} />

      {fields.kind === 'legislation' && (
        <>
          <label className={styles.label} htmlFor="law-compilation">
            Compilation
          </label>
          <input
            id="law-compilation"
            className={styles.input}
            value={fields.compilation}
            onChange={set('compilation')}
            placeholder="Compilation No. 129"
          />
          <label className={styles.label} htmlFor="law-in-force">
            Compilation in force from, YYYY-MM-DD
          </label>
          <input id="law-in-force" className={styles.input} value={fields.inForceFrom} onChange={set('inForceFrom')} />
        </>
      )}

      <label className={styles.label} htmlFor="law-standing">
        Standing today
      </label>
      <select id="law-standing" className={styles.input} value={fields.standing} onChange={set('standing')}>
        {STANDINGS[fields.kind].map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>

      <label className={styles.label} htmlFor="law-standing-note">
        Note shown with the standing
      </label>
      <input id="law-standing-note" className={styles.textarea} value={fields.standingNote} onChange={set('standingNote')} />

      <label className={styles.label} htmlFor="law-client-type">
        Who sees it
      </label>
      <select id="law-client-type" className={styles.input} value={fields.clientType} onChange={set('clientType')}>
        <option value="both">Both editions</option>
        <option value="corporate">Companies</option>
        <option value="smsf">Trustees</option>
      </select>

      <label className={styles.label} htmlFor="law-summary">
        Summary, one sentence
      </label>
      <input id="law-summary" className={styles.textarea} value={fields.summary} onChange={set('summary')} />

      <label className={styles.label} htmlFor="law-body">
        What it decided or provides, in markdown
      </label>
      <textarea id="law-body" className={styles.textarea} rows={6} value={fields.body} onChange={set('body')} />

      <label className={styles.label} htmlFor="law-open">
        What is still open
      </label>
      <textarea id="law-open" className={styles.textarea} rows={2} value={fields.stillOpen} onChange={set('stillOpen')} />

      <label className={styles.label} htmlFor="law-aliases">
        Words in the Brief that link to it, comma separated
      </label>
      <input id="law-aliases" className={styles.textarea} value={fields.aliases} onChange={set('aliases')} placeholder="Block Earner, Web3 Ventures" />

      <label className={styles.label} htmlFor="law-related">
        Related entry slugs, comma separated
      </label>
      <input id="law-related" className={styles.textarea} value={fields.relatedSlugs} onChange={set('relatedSlugs')} />

      <p className={styles.hint}>
        Describe what the source says, in plain words. Keep to what was decided or enacted: no view on what a reader
        should do.
      </p>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <button type="submit" className={styles.primaryButton} disabled={pending}>
        {pending ? 'Creating…' : 'Create draft'}
      </button>
    </form>
  );
}
