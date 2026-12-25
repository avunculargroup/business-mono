import type { Metadata } from 'next';
import type { Signal } from '@platform/data';
import { EmptyDay } from '@/components/EmptyDay';
import { Freshness } from '@/components/Freshness';
import { requireClientEdition } from '@/lib/client-editions/resolve';
import { releaseFacts, signalLabel, signalWeight } from '@/lib/signals';
import { requireClientRepositories, readContext } from '@/lib/repositories';
import page from '@/components/Page.module.css';
import styles from './signals.module.css';

export const metadata: Metadata = { title: 'Signals' };

export default async function SignalsPage() {
  const repositories = await requireClientRepositories();
  const ctx = readContext();

  const [edition, signals] = await Promise.all([
    requireClientEdition(),
    repositories.signals.list(ctx, { limit: 100 }),
  ]);

  // Sorted by relevance to the persona, then by recency. Stable within a
  // weight band, so the underlying date ordering from the adapter survives.
  const ordered = [...signals].sort(
    (a, b) =>
      signalWeight(a.changeType, edition.signalWeights)
      - signalWeight(b.changeType, edition.signalWeights),
  );

  return (
    <>
      <header className={page.header}>
        <h1 className={page.title}>Signals</h1>
        <p className={page.lede}>{edition.copy.ledes.signals}</p>
      </header>

      {ordered.length === 0 ? (
        <EmptyDay
          headline={edition.copy.emptyStates.signalsNone.headline}
          detail={edition.copy.emptyStates.signalsNone.detail}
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
        <span className={styles.changeType}>{signalLabel(signal.changeType)}</span>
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

      <ReleaseFacts signal={signal} />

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

/** What the vendor published about a release, as neutral facts. Nothing for other change types. */
function ReleaseFacts({ signal }: { signal: Signal }) {
  const facts = releaseFacts(signal.release);
  if (facts.length === 0) return null;

  return (
    <ul className={styles.facts} aria-label="From the release">
      {facts.map((fact) => (
        <li key={fact} className={styles.fact}>
          {fact}
        </li>
      ))}
    </ul>
  );
}
