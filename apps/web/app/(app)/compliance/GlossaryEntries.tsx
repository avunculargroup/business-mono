'use client';

import { useState, useTransition } from 'react';
import { Check, ExternalLink, Plus, Undo2 } from 'lucide-react';
import {
  addGlossaryLink,
  approveGlossaryLink,
  createGlossaryEntry,
  withdrawGlossaryLink,
} from '@/app/actions/clientGlossary';
import { GlossaryPreview, ReadEntryButton, type GlossaryPreviewEntry } from './GlossaryPreview';
import styles from './compliance.module.css';

export interface GlossaryLinkRow {
  id: string;
  kind: string;
  title: string;
  url: string;
  sourceName: string;
  lengthNote: string | null;
  status: string;
  checkedAt: string | null;
}

export interface GlossaryEntryRow extends GlossaryPreviewEntry {
  id: string;
  slug: string;
  status: string;
  links: GlossaryLinkRow[];
}

type Result = { error?: string; success?: boolean };

/**
 * The Minute glossary, as something a founder can fill and vet.
 *
 * Entries publish through the review queue below, like library entries. Links
 * are approved here, one at a time: a subscriber sees a link only once someone
 * has opened it and said so, and the database refuses an article whose host is
 * not an approved publisher's. A withdrawn link stays on the row, so it can
 * come back without being typed in again.
 */
export function GlossaryEntries({ entries }: { entries: GlossaryEntryRow[] }) {
  const [adding, setAdding] = useState(false);

  return (
    <>
      <button type="button" className={styles.primaryButton} onClick={() => setAdding((open) => !open)}>
        <Plus size={16} strokeWidth={1.5} />
        {adding ? 'Cancel' : 'New entry'}
      </button>

      {adding && <EntryForm onDone={() => setAdding(false)} />}

      {entries.length === 0 ? (
        <p className={styles.empty}>No glossary entries yet.</p>
      ) : (
        <ul className={styles.list}>
          {entries.map((entry) => (
            <EntryCard key={entry.id} entry={entry} />
          ))}
        </ul>
      )}
    </>
  );
}

function EntryCard({ entry }: { entry: GlossaryEntryRow }) {
  const [addingLink, setAddingLink] = useState(false);
  const [reading, setReading] = useState(false);
  const matches = [...entry.aliases, ...entry.metricKeys];

  return (
    <li className={styles.card}>
      <div className={styles.cardHead}>
        <div>
          <h3 className={styles.cardTitle}>{entry.term}</h3>
          <p className={styles.cardDetail}>
            <code className={styles.slug}>{entry.slug}</code> · {entry.category}
            {matches.length > 0 ? ` · links from: ${matches.join(', ')}` : ' · links from nothing yet'}
          </p>
        </div>
        <span className={styles.statusBadge}>{entry.status.replace(/_/g, ' ')}</span>
      </div>

      {entry.links.length === 0 ? (
        <p className={styles.empty}>No explainer links.</p>
      ) : (
        <ul className={styles.entryList}>
          {entry.links.map((link) => (
            <LinkRow key={link.id} link={link} />
          ))}
        </ul>
      )}

      {addingLink ? (
        <LinkForm entryId={entry.id} onDone={() => setAddingLink(false)} />
      ) : (
        <div className={styles.formActions}>
          <ReadEntryButton reading={reading} onToggle={() => setReading((open) => !open)} />
          <button type="button" className={styles.ghostButton} onClick={() => setAddingLink(true)}>
            <Plus size={16} strokeWidth={1.5} />
            Add a link
          </button>
        </div>
      )}

      {reading && <GlossaryPreview entry={entry} />}
    </li>
  );
}

function LinkRow({ link }: { link: GlossaryLinkRow }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<Result>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.error) setError(result.error);
    });
  }

  return (
    <li className={styles.entryRow}>
      <span>
        <a href={link.url} target="_blank" rel="noreferrer noopener">
          {link.title} <ExternalLink size={12} strokeWidth={1.5} aria-hidden="true" />
        </a>
        <br />
        <span className={styles.hint}>
          {link.kind} · {link.sourceName}
          {link.lengthNote ? ` · ${link.lengthNote}` : ''}
          {link.checkedAt ? ` · checked ${link.checkedAt.slice(0, 10)}` : ''}
        </span>
        {error && (
          <span className={styles.error} role="alert">
            {error}
          </span>
        )}
      </span>
      <span className={styles.formActions}>
        <span className={styles.statusBadge}>{link.status}</span>
        {link.status === 'approved' ? (
          <button
            type="button"
            className={styles.ghostButton}
            disabled={pending}
            onClick={() => run(() => withdrawGlossaryLink(link.id))}
          >
            <Undo2 size={16} strokeWidth={1.5} />
            Withdraw
          </button>
        ) : (
          <button
            type="button"
            className={styles.primaryButton}
            disabled={pending}
            onClick={() => run(() => approveGlossaryLink(link.id))}
          >
            <Check size={16} strokeWidth={1.5} />
            Approve
          </button>
        )}
      </span>
    </li>
  );
}

function LinkForm({ entryId, onDone }: { entryId: string; onDone: () => void }) {
  const [kind, setKind] = useState<'article' | 'video' | 'paper'>('article');
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [sourceName, setSourceName] = useState('');
  const [lengthNote, setLengthNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await addGlossaryLink({ entryId, kind, title, url, sourceName, lengthNote });
      if (result.error) setError(result.error);
      else onDone();
    });
  }

  const id = (name: string) => `link-${name}-${entryId}`;

  return (
    <form className={styles.form} onSubmit={submit}>
      <label className={styles.label} htmlFor={id('kind')}>
        Kind
      </label>
      <select
        id={id('kind')}
        className={styles.input}
        value={kind}
        onChange={(event) => setKind(event.target.value as 'article' | 'video' | 'paper')}
      >
        <option value="article">Article</option>
        <option value="video">Video</option>
        <option value="paper">Paper</option>
      </select>

      <label className={styles.label} htmlFor={id('title')}>
        Title, as its publisher wrote it
      </label>
      <input id={id('title')} className={styles.textarea} value={title} onChange={(e) => setTitle(e.target.value)} />

      <label className={styles.label} htmlFor={id('url')}>
        Link
      </label>
      <input id={id('url')} className={styles.textarea} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />

      <label className={styles.label} htmlFor={id('source')}>
        Publisher, or channel for a video
      </label>
      <input id={id('source')} className={styles.textarea} value={sourceName} onChange={(e) => setSourceName(e.target.value)} />

      <label className={styles.label} htmlFor={id('length')}>
        Length
      </label>
      <input
        id={id('length')}
        className={styles.input}
        value={lengthNote}
        onChange={(e) => setLengthNote(e.target.value)}
        placeholder="5 min read"
      />
      <p className={styles.hint}>
        Added links wait as proposed. Open each one before you approve it: an article also needs its
        publisher approved.
      </p>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <button type="submit" className={styles.primaryButton} disabled={pending}>
        {pending ? 'Adding…' : 'Add link'}
      </button>
    </form>
  );
}

function EntryForm({ onDone }: { onDone: () => void }) {
  const [fields, setFields] = useState({
    slug: '',
    term: '',
    category: 'bitcoin' as 'indicators' | 'bitcoin' | 'macro' | 'treasury',
    summary: '',
    body: '',
    aliases: '',
    metricKeys: '',
    relatedSlugs: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const set = (name: keyof typeof fields) => (event: { target: { value: string } }) =>
    setFields((current) => ({ ...current, [name]: event.target.value }));

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await createGlossaryEntry(fields);
      if (result.error) setError(result.error);
      else onDone();
    });
  }

  return (
    <form className={styles.card} onSubmit={submit}>
      <label className={styles.label} htmlFor="glossary-term">
        Term
      </label>
      <input id="glossary-term" className={styles.textarea} value={fields.term} onChange={set('term')} />

      <label className={styles.label} htmlFor="glossary-slug">
        Slug
      </label>
      <input id="glossary-slug" className={styles.input} value={fields.slug} onChange={set('slug')} placeholder="hash-rate" />

      <label className={styles.label} htmlFor="glossary-category">
        Category
      </label>
      <select id="glossary-category" className={styles.input} value={fields.category} onChange={set('category')}>
        <option value="indicators">Indicators</option>
        <option value="bitcoin">Bitcoin</option>
        <option value="macro">Economy</option>
        <option value="treasury">Treasury</option>
      </select>

      <label className={styles.label} htmlFor="glossary-summary">
        Summary, one sentence
      </label>
      <input id="glossary-summary" className={styles.textarea} value={fields.summary} onChange={set('summary')} />

      <label className={styles.label} htmlFor="glossary-body">
        Body, in markdown
      </label>
      <textarea id="glossary-body" className={styles.textarea} rows={6} value={fields.body} onChange={set('body')} />

      <label className={styles.label} htmlFor="glossary-aliases">
        Words that link to it, comma separated
      </label>
      <input id="glossary-aliases" className={styles.textarea} value={fields.aliases} onChange={set('aliases')} />
      <p className={styles.hint}>
        Matched as whole words in headlines and the Report. A word in capitals only, like CPI,
        matches in that case only.
      </p>

      <label className={styles.label} htmlFor="glossary-keys">
        Indicator keys, comma separated
      </label>
      <input id="glossary-keys" className={styles.textarea} value={fields.metricKeys} onChange={set('metricKeys')} placeholder="mayer_multiple, macro:us_m2" />

      <label className={styles.label} htmlFor="glossary-related">
        Related entry slugs, comma separated
      </label>
      <input id="glossary-related" className={styles.textarea} value={fields.relatedSlugs} onChange={set('relatedSlugs')} />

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
