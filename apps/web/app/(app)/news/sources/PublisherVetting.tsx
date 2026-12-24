'use client';

import { useState } from 'react';
import { Button } from '@platform/ui/Button';
import { useToast } from '@platform/ui/ToastProvider';
import { approvePublisherHost, ignorePublisherHost, mapHostToPublisher } from '@/app/actions/briefHeadlines';
import {
  IGNORE_REASONS,
  IGNORE_REASON_LABELS,
  REDISTRIBUTION_LABELS,
  REDISTRIBUTION_OPTIONS,
  type IgnoreReason,
  type Redistribution,
} from '@/lib/news/publishers';
import styles from './sources.module.css';

export interface QueueRow {
  host: string;
  items30d: number;
  strong30d: number;
  briefDrops: number;
}

export interface PublisherRow {
  id: string;
  name: string;
  status: 'approved' | 'ignored' | 'platform';
  hosts: string[];
}

interface Props {
  initialQueue: QueueRow[];
  initialPublishers: PublisherRow[];
}

type Choice = 'approve' | 'map' | 'ignore';

/** Suggest a name from the host: coindesk.com → Coindesk. A founder edits it. */
function suggestName(host: string): string {
  const base = host.split('.').slice(-2, -1)[0] ?? host;
  return base.charAt(0).toUpperCase() + base.slice(1);
}

/**
 * Sites that turn up in the feed without a vetted publisher. Only stories from
 * approved publishers can reach Minute's "In the news", so this list is the
 * way a new site gets in.
 */
export function PublisherVetting({ initialQueue, initialPublishers }: Props) {
  const [queue, setQueue] = useState(initialQueue);
  const [publishers, setPublishers] = useState(initialPublishers);
  const [open, setOpen] = useState<string | null>(null);
  const [choice, setChoice] = useState<Choice>('approve');
  const [name, setName] = useState('');
  const [redistribution, setRedistribution] = useState<Redistribution>('internal_only');
  const [mapTo, setMapTo] = useState('');
  const [reason, setReason] = useState<IgnoreReason>('aggregator');
  const [saving, setSaving] = useState(false);
  const { success, error } = useToast();

  const approved = publishers.filter((p) => p.status === 'approved');
  const ignored = publishers.filter((p) => p.status === 'ignored');
  const platforms = publishers.filter((p) => p.status === 'platform');

  const start = (host: string) => {
    setOpen(host);
    setChoice('approve');
    setName(suggestName(host));
    setRedistribution('internal_only');
    setMapTo('');
    setReason('aggregator');
  };

  const finish = (host: string, publisher: PublisherRow) => {
    setQueue((prev) => prev.filter((q) => q.host !== host));
    setPublishers((prev) => {
      const existing = prev.find((p) => p.id === publisher.id);
      if (existing) return prev.map((p) => (p.id === publisher.id ? { ...p, hosts: [...p.hosts, host].sort() } : p));
      return [...prev, publisher].sort((a, b) => a.name.localeCompare(b.name));
    });
    setOpen(null);
  };

  const handleSave = async (e: React.FormEvent, host: string) => {
    e.preventDefault();
    setSaving(true);
    if (choice === 'approve') {
      const result = await approvePublisherHost(host, name, redistribution);
      setSaving(false);
      if ('error' in result) return error(result.error);
      finish(host, {
        id: `new:${host}`,
        name: name.trim(),
        status: 'approved',
        hosts: [host],
      });
      success(`${name.trim()} approved${result.attributed ? `, ${result.attributed} stories attributed` : ''}`);
    } else if (choice === 'map') {
      const result = await mapHostToPublisher(host, mapTo);
      setSaving(false);
      if ('error' in result) return error(result.error);
      const target = publishers.find((p) => p.id === mapTo)!;
      finish(host, target);
      success(`${host} added to ${target.name}`);
    } else {
      const result = await ignorePublisherHost(host, name, reason);
      setSaving(false);
      if ('error' in result) return error(result.error);
      finish(host, {
        id: `new:${host}`,
        name: name.trim() || host,
        status: 'ignored',
        hosts: [host],
      });
      success(`${host} will stay out of the Brief`);
    }
  };

  return (
    <section id="publishers" className={styles.healthPanel} aria-labelledby="publisher-vetting">
      <div className={styles.healthHeader}>
        <h2 id="publisher-vetting" className={styles.healthTitle}>
          Publishers for Minute
        </h2>
        <p className={styles.healthIntro}>
          Minute’s “In the news” only uses stories from approved publishers. Sites below showed up in the feed this
          month without one.
        </p>
      </div>

      <h3 className={styles.vetHeading}>To vet ({queue.length})</h3>
      {queue.length === 0 ? (
        <p className={styles.healthIntro}>Every site with regular stories has been vetted.</p>
      ) : (
        <ul className={styles.vetList}>
          {queue.map((row) => (
            <li key={row.host} className={styles.vetRow}>
              <div className={styles.vetSummary}>
                <span className={styles.vetHost}>{row.host}</span>
                <span className={styles.vetMeta}>
                  {row.items30d} stories this month, {row.strong30d} strong
                  {row.briefDrops > 0 ? `, kept out of the Brief ${row.briefDrops} times` : ''}
                </span>
                {open !== row.host && (
                  <Button size="sm" variant="secondary" onClick={() => start(row.host)}>
                    Vet
                  </Button>
                )}
              </div>

              {open === row.host && (
                <form className={styles.vetForm} onSubmit={(e) => handleSave(e, row.host)}>
                  <fieldset className={styles.vetChoices}>
                    <legend className={styles.visuallyHidden}>Decision for {row.host}</legend>
                    {(
                      [
                        ['approve', 'Approve as a new publisher'],
                        ['map', 'Same as a publisher already approved'],
                        ['ignore', 'Ignore'],
                      ] as const
                    ).map(([value, label]) => (
                      <label key={value} className={styles.vetChoice}>
                        <input
                          type="radio"
                          name={`choice-${row.host}`}
                          value={value}
                          checked={choice === value}
                          onChange={() => setChoice(value)}
                        />
                        {label}
                      </label>
                    ))}
                  </fieldset>

                  {choice !== 'map' && (
                    <label className={styles.vetField}>
                      Publisher name
                      <input value={name} onChange={(e) => setName(e.target.value)} required={choice === 'approve'} />
                    </label>
                  )}
                  {choice === 'approve' && (
                    <label className={styles.vetField}>
                      Use of headlines
                      <select
                        value={redistribution}
                        onChange={(e) => setRedistribution(e.target.value as Redistribution)}
                      >
                        {REDISTRIBUTION_OPTIONS.map((o) => (
                          <option key={o} value={o}>
                            {REDISTRIBUTION_LABELS[o]}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {choice === 'map' && (
                    <label className={styles.vetField}>
                      Publisher
                      <select value={mapTo} onChange={(e) => setMapTo(e.target.value)} required>
                        <option value="">Pick one</option>
                        {approved
                          .filter((p) => !p.id.startsWith('new:'))
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                  {choice === 'ignore' && (
                    <label className={styles.vetField}>
                      Reason
                      <select value={reason} onChange={(e) => setReason(e.target.value as IgnoreReason)}>
                        {IGNORE_REASONS.map((r) => (
                          <option key={r} value={r}>
                            {IGNORE_REASON_LABELS[r]}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  <div className={styles.vetButtons}>
                    <Button type="submit" size="sm" loading={saving}>
                      Save
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(null)}>
                      Cancel
                    </Button>
                  </div>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}

      <details className={styles.vetDetails}>
        <summary>
          Approved ({approved.length}), platforms ({platforms.length}) and ignored ({ignored.length})
        </summary>
        <ul className={styles.vetList}>
          {[...approved, ...platforms, ...ignored].map((p) => (
            <li key={p.id} className={styles.vetSummary}>
              <span className={styles.vetHost}>{p.name}</span>
              <span className={styles.vetMeta}>
                {p.status === 'ignored'
                  ? 'Ignored · '
                  : p.status === 'platform'
                    ? 'Platform, stories vetted one by one · '
                    : ''}
                {p.hosts.length > 0 ? p.hosts.join(', ') : 'No site yet'}
              </span>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
