import type { Metadata } from 'next';
import type { Signal } from '@platform/data';
import { EmptyDay } from '@/components/EmptyDay';
import { Freshness } from '@/components/Freshness';
import { requireClientEdition } from '@/lib/client-editions/resolve';
import { requireClientRepositories, readContext } from '@/lib/repositories';
import page from '@/components/Page.module.css';
import styles from './signals.module.css';

export const metadata: Metadata = { title: 'Signals' };

/**
 * Position of a signal's change type in the edition's weights, most relevant
 * first. The weights order the feed and hide nothing from either edition.
 */
function weight(signal: Signal, order: ReadonlyArray<string>): number {
  const index = order.findIndex((prefix) => signal.changeType.startsWith(prefix));
  return index === -1 ? order.length : index;
}

export default async function SignalsPage() {
  const repositories = await requireClientRepositories();
  const ctx = readContext();

  const [edition, signals] = await Promise.all([
    requireClientEdition(),
    repositories.signals.list(ctx, { limit: 100 }),
  ]);

  // Sorted by relevance to the persona, then by recency. Stable within a
  // weight band, so the underlying date ordering from the adapter survives.
  const ordered = [...signals].sort((a, b) => weight(a, edition.signalWeights) - weight(b, edition.signalWeights));

  return (
    <>
      <header className={page.header}>
        <h1 className={page.title}>Signals</h1>
        <p className={page.lede}>
          What has changed at the vendors, registers and standards that matter. Every entry is
          a stated change with a date and a source. A release is an event, not news — nothing
          here is characterised as good or bad.
        </p>
      </header>

      {ordered.length === 0 ? (
        <EmptyDay
          headline="Nothing has changed"
          detail={
            'No monitored provider, register or standard has moved in a way worth reporting. '
            + 'A quiet week in this feed is a good week, and it is the usual one.'
          }
        />
      ) : (
        <ul className={styles.list}>
          {ordered.map((signal) => (
            <SignalRow key={signal.id} signal={signal} />
          ))}
        </ul>
      )}
    </>
  );
}

function SignalRow({ signal }: { signal: Signal }) {
  return (
    <li className={`${styles.signal} ${signal.isAbsenceSignal ? styles.absence : ''}`}>
      <div className={styles.head}>
        <h2 className={styles.entity}>{signal.entityName}</h2>
        <span className={styles.changeType}>{signal.changeType.replace(/_/g, ' ')}</span>
        {signal.isAbsenceSignal ? (
          <span className={styles.changeType}>expected, not observed</span>
        ) : null}
      </div>

      <div className={styles.transition}>
        {signal.previousState ? (
          <>
            <span className={styles.state}>{signal.previousState}</span>
            <span className={styles.arrow} aria-label="changed to">
              →
            </span>
          </>
        ) : null}
        <span className={styles.state}>{signal.currentState}</span>
      </div>

      {signal.clientNote ? (
        /* client_note, never curator_note. The internal note is written for a
           director and is allowed to have a view; it is not even in the query. */
        <p className={styles.note}>{signal.clientNote}</p>
      ) : null}

      <div className={styles.rail}>
        <Freshness asAt={signal.observedAt} />
        <span>
          {signal.provenance.sourceUrl ? (
            <a href={signal.provenance.sourceUrl} target="_blank" rel="noreferrer noopener">
              {signal.provenance.sourceName}
            </a>
          ) : (
            signal.provenance.sourceName
          )}
        </span>
        <span>{signal.provenance.basis}</span>
      </div>
    </li>
  );
}
