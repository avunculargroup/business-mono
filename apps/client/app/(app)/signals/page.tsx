import type { Metadata } from 'next';
import type { Signal } from '@platform/data';
import type { EcosystemChangeType } from '@platform/shared';
import { EmptyDay } from '@/components/EmptyDay';
import { Freshness } from '@/components/Freshness';
import { requireClientEdition } from '@/lib/client-editions/resolve';
import {
  SIGNAL_EXPLANATIONS,
  SIGNAL_LABELS,
  SIGNAL_TERMS,
  signalFacts,
  signalLabel,
  signalWeight,
  type SignalTermKey,
} from '@/lib/signals';
import { requireClientRepositories, readContext } from '@/lib/repositories';
import { noteVisit } from '@/lib/usage';
import page from '@/components/Page.module.css';
import styles from './signals.module.css';

export const metadata: Metadata = { title: 'Signals' };

export default async function SignalsPage() {
  const repositories = await requireClientRepositories();
  noteVisit(repositories, 'signals');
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
        <>
          <ul className={styles.list}>
            {ordered.map((signal) => (
              <SignalRow key={signal.id} signal={signal} />
            ))}
          </ul>
          <Glossary signals={ordered} />
        </>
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

      <SignalFacts signal={signal} />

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

/** What the source published about a change, as neutral facts. Nothing when there are none. */
function SignalFacts({ signal }: { signal: Signal }) {
  const { facts } = signalFacts(signal);
  if (facts.length === 0) return null;

  return (
    <ul className={styles.facts} aria-label="From the source">
      {facts.map((fact) => (
        <li key={fact} className={styles.fact}>
          {fact}
        </li>
      ))}
    </ul>
  );
}

/**
 * Plain explanations of the kinds of change and the terms on this page, and
 * only those, so a reader who has never seen a release note or a CVE can follow
 * the feed without a lookup.
 */
function Glossary({ signals }: { signals: Signal[] }) {
  const kinds: EcosystemChangeType[] = [];
  const terms = new Set<SignalTermKey>();
  for (const signal of signals) {
    const kind = signal.changeType as EcosystemChangeType;
    if (Object.hasOwn(SIGNAL_EXPLANATIONS, kind) && !kinds.includes(kind)) kinds.push(kind);
    for (const term of signalFacts(signal).terms) terms.add(term);
  }
  if (kinds.length === 0 && terms.size === 0) return null;

  return (
    <section className={styles.glossary} aria-labelledby="signals-glossary">
      <h2 id="signals-glossary" className={styles.glossaryTitle}>
        What these mean
      </h2>
      <dl>
        {kinds.map((kind) => (
          <div key={kind} className={styles.glossaryEntry}>
            <dt>{SIGNAL_LABELS[kind]}</dt>
            <dd>{SIGNAL_EXPLANATIONS[kind]}</dd>
          </div>
        ))}
        {[...terms].map((key) => (
          <div key={key} className={styles.glossaryEntry}>
            <dt>{SIGNAL_TERMS[key].term}</dt>
            <dd>{SIGNAL_TERMS[key].meaning}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
