import type { Finding } from '@platform/data';
import { GoldBlock } from '@/components/GoldBlock';
import { CiteFinding } from './CiteFinding';
import styles from './edition.module.css';

/**
 * The parts of an edition that today's Brief and a past one share.
 *
 * Moved out of the Brief page when `/editions/[date]` arrived, so the two
 * render a finding the same way. A past edition that drew its cards
 * differently would read as a different product, or as a reconstruction. Spec:
 * `docs/features/client-app/editions-spec.md`.
 */

export function Masthead({
  date,
  title,
  lede,
}: {
  date: string | null;
  title: string;
  lede: string | null;
}) {
  return (
    <header className={styles.masthead}>
      {date ? <p className={styles.eyebrow}>{date}</p> : null}
      <h1 className={styles.title}>{title}</h1>
      {lede ? <p className={styles.lede}>{lede}</p> : null}
    </header>
  );
}

/**
 * A section with a margin note saying how it was produced. The note sits next
 * to the thing it describes rather than in a footer nobody reads.
 *
 * Sections carry no number: the heading, in the display serif, stands beside
 * the gold block. Numbers read as a report's apparatus, and the Brief is read
 * through, not cited by section.
 */
export function EditionSection({
  id,
  label,
  margin,
  children,
}: {
  id: string;
  label: string;
  margin: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className={styles.section} aria-labelledby={`${id}-heading`}>
      <div className={styles.body}>
        <h2 id={`${id}-heading`} className={styles.label}>
          <GoldBlock />
          {label}
        </h2>
        {children}
      </div>
      <p className={styles.margin}>{margin}</p>
    </section>
  );
}

/** A plain sentence saying what is absent, set as body text rather than as an error. */
export function Stated({ children }: { children: React.ReactNode }) {
  return <p className={styles.stated}>{children}</p>;
}

/**
 * How a provenance basis reads to a subscriber.
 *
 * The contract's three words are precise and none of them explains itself on a
 * card. "Derived" in particular has to say whose derivation it is: a figure
 * this platform computed from a provider's series is a different kind of claim
 * from one the provider published, and the rail is where that distinction is
 * either made or lost.
 */
const BASIS_LABEL: Record<Finding['provenance'][number]['basis'], string> = {
  reported: 'as published',
  observed: 'observed',
  derived: 'computed from this source',
};

/**
 * The findings of one brief. The brief's id and date go to each row so a
 * finding cited into a pack records which edition it came from.
 */
export function FindingList({
  findings,
  briefId,
  briefDate,
}: {
  findings: Finding[];
  briefId: string;
  briefDate: string;
}) {
  return (
    <ul className={styles.findings}>
      {findings.map((finding) => (
        <FindingRow key={finding.id} finding={finding} briefId={briefId} briefDate={briefDate} />
      ))}
    </ul>
  );
}

function FindingRow({
  finding,
  briefId,
  briefDate,
}: {
  finding: Finding;
  briefId: string;
  briefDate: string;
}) {
  return (
    <li className={styles.finding}>
      <div className={styles.findingHead}>
        {/* The type as a neutral label. Never coloured by direction — a
            threshold crossing is an event, not news. */}
        <span className={styles.type}>{finding.findingType}</span>
        <span className={styles.asAt}>
          As at <span className="mono">{finding.asAt || 'not stated'}</span>
        </span>
      </div>

      <h3 className={styles.headline}>
        {finding.headline || 'This finding was stored without a description'}
      </h3>

      {finding.detail ? <p className={styles.detail}>{finding.detail}</p> : null}

      {/* The measurement, not a sentence about it. A subscriber paying to be
          told what changed is owed the figure and the distribution it was
          judged against; without them the card is an assertion. */}
      {finding.evidence.length > 0 ? (
        <dl className={styles.evidence}>
          {finding.evidence.map((row, index) => (
            <div key={`${finding.id}-e${index}`} className={styles.evidenceRow}>
              <dt className={styles.evidenceLabel}>{row.label}</dt>
              <dd className={styles.evidenceValue}>{row.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      <div className={styles.rail}>
        {finding.provenance.length === 0 ? (
          /* Absence is a fact. A finding with no source says so rather than
             rendering an empty rail that reads as "no rail needed". */
          <span>Source not attached</span>
        ) : (
          finding.provenance.map((source, index) => (
            <span key={`${finding.id}-p${index}`}>
              {source.sourceUrl ? (
                <a href={source.sourceUrl} target="_blank" rel="noreferrer noopener">
                  {source.sourceName}
                </a>
              ) : (
                source.sourceName
              )}
              {', '}
              {BASIS_LABEL[source.basis]}
            </span>
          ))
        )}
      </div>

      {/* Only a sourced finding is citable. A pack's appendix is what lets a
          reader check the argument, and a finding with no source would enter
          it with nothing to check. */}
      {finding.provenance.length > 0 ? (
        <div className={styles.citeRow}>
          <CiteFinding finding={finding} briefId={briefId} briefDate={briefDate} />
        </div>
      ) : null}
    </li>
  );
}
