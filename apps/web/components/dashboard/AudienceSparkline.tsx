import { sparklinePath } from '@/lib/indicators/format';
import styles from './AudienceCards.module.css';

/** The indicator cards' sparkline, at the audience row's height. Draws nothing for a flat or short series. */
export function AudienceSparkline({ series }: { series: number[] }) {
  if (series.every((v) => v === series[0])) return null;
  const spark = sparklinePath(series, 240, 32);
  if (!spark) return null;
  return (
    <div className={styles.spark}>
      <svg viewBox={`0 0 ${spark.w} ${spark.h}`} preserveAspectRatio="none" aria-hidden="true">
        <path
          d={spark.d}
          fill="none"
          stroke="var(--color-accent-base)"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx={spark.last[0].toFixed(1)} cy={spark.last[1].toFixed(1)} r="2.5" fill="var(--color-accent-dark)" />
      </svg>
    </div>
  );
}
