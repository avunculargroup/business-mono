'use client';

import { useState, useTransition } from 'react';
import { setClientFeedbackStatus } from '@/app/actions/clientFeedback';
import {
  FEEDBACK_STATUSES,
  KIND_LABELS,
  STATUS_LABELS,
  type FeedbackKind,
  type FeedbackStatus,
} from '@/lib/clients/feedback';
import styles from './feedback.module.css';

export interface InboxRow {
  id: string;
  kind: string;
  status: string;
  createdAt: string;
  account: string;
  where: string;
  what: string;
}

const FILTERS: Array<{ key: 'all' | FeedbackKind; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'problem', label: 'Problems' },
  { key: 'idea', label: 'Ideas' },
  { key: 'section', label: 'Sections' },
  { key: 'brief', label: 'Briefs' },
];

function when(iso: string) {
  return new Date(iso).toLocaleString('en-AU', {
    timeZone: 'Australia/Melbourne',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function FeedbackInbox({ rows }: { rows: InboxRow[] }) {
  const [filter, setFilter] = useState<'all' | FeedbackKind>('all');
  const [statuses, setStatuses] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const shown = filter === 'all' ? rows : rows.filter((row) => row.kind === filter);

  function change(id: string, status: FeedbackStatus) {
    setStatuses((now) => ({ ...now, [id]: status }));
    startTransition(async () => {
      const result = await setClientFeedbackStatus(id, status);
      if ('error' in result && result.error) {
        setFailed(result.error);
        setStatuses((now) => {
          const { [id]: _dropped, ...rest } = now;
          return rest;
        });
      }
    });
  }

  return (
    <section aria-label="Feedback">
      <div className={styles.filters} role="group" aria-label="Show">
        {FILTERS.map((one) => (
          <button
            key={one.key}
            type="button"
            className={styles.filter}
            aria-pressed={filter === one.key}
            onClick={() => setFilter(one.key)}
          >
            {one.label}
          </button>
        ))}
      </div>

      {failed ? <p className={styles.readError}>The status was not saved: {failed}</p> : null}

      {shown.length === 0 ? (
        <p className={styles.empty}>No feedback yet.</p>
      ) : (
        <ul className={styles.list}>
          {shown.map((row) => {
            const status = statuses[row.id] ?? row.status;
            return (
              <li key={row.id} className={styles.row}>
                <span className={styles.kind} data-kind={row.kind}>
                  {KIND_LABELS[row.kind as FeedbackKind] ?? row.kind}
                </span>
                <span className={styles.where}>{row.where}</span>
                <span className={styles.what}>{row.what}</span>
                <span className={styles.meta}>
                  {row.account} · {when(row.createdAt)}
                </span>
                <label className={styles.status}>
                  <span className={styles.visuallyHidden}>Status</span>
                  <select
                    value={status}
                    onChange={(event) => change(row.id, event.target.value as FeedbackStatus)}
                  >
                    {FEEDBACK_STATUSES.map((key) => (
                      <option key={key} value={key}>
                        {STATUS_LABELS[key]}
                      </option>
                    ))}
                  </select>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
