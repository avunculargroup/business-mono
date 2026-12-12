import type { Metadata } from 'next';
import type { IndicatorReading } from '@platform/data';
import { ChangeFigure } from '@/components/ChangeFigure';
import { EmptyDay } from '@/components/EmptyDay';
import { Freshness } from '@/components/Freshness';
import { requireClientRepositories, readContext } from '@/lib/repositories';
import page from '@/components/Page.module.css';
import styles from './indicators.module.css';

export const metadata: Metadata = { title: 'Indicators' };

/**
 * Reference data, presented as reference data.
 *
 * No composite score, no signal light, no "current reading". Every series
 * states its source and its cadence, values are monospaced, and the only gold
 * on the page is the freshness dot.
 *
 * Each figure carries its change since the previous observation, which this
 * page once declined to show: a delta invites an arrow, an arrow invites a
 * colour, and a coloured arrow next to a price is an editorial position. The
 * chain is cut at the first link instead. The change is a signed figure in the
 * one text colour, with no arrow, computed by a view with a `derived` basis and
 * dated by the observation it is measured from. See
 * `docs/features/client-app/indicator-change-spec.md`.
 */
export default async function IndicatorsPage() {
  const repositories = await requireClientRepositories();
  const ctx = readContext();

  const series = await repositories.indicators.latest(ctx);

  return (
    <>
      <header className={page.header}>
        <h1 className={page.title}>Indicators</h1>
        <p className={page.lede}>
          Macro and on-chain series, as reference data. Each carries its source and its update
          cadence. Nothing here is a reading, a score or a view; the figures are the figures.
        </p>
      </header>

      {series.length === 0 ? (
        <EmptyDay
          headline="No series are currently available"
          detail={
            'No indicator is reporting observations to your account. This is a state on our '
            + 'side rather than a quiet market.'
          }
        />
      ) : (
        <div className={styles.grid}>
          {series.map((one) => (
            <SeriesCard key={one.key} series={one} />
          ))}
        </div>
      )}
    </>
  );
}

function SeriesCard({ series }: { series: IndicatorReading }) {
  return (
    <article className={styles.series}>
      <h2 className={styles.label}>{series.label}</h2>

      <p className={styles.value}>
        {series.value}
        {series.unit ? <span className={styles.unit}>{series.unit}</span> : null}
      </p>
      <p className={styles.prior}>
        <ChangeFigure change={series.change} absent="No previous observation held" />
      </p>

      <div className={styles.meta}>
        <Freshness
          asAt={series.lastObservedAt}
          expectedCadenceDays={series.expectedCadenceDays}
        />
        <span>{series.sourceName}</span>
        <span>every {series.expectedCadenceDays}d</span>
      </div>
    </article>
  );
}
