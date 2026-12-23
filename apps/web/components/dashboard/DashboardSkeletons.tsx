import { Card } from '@platform/ui/Card';
import { SkeletonLoader } from '@platform/ui/SkeletonLoader';
import styles from './DashboardSkeletons.module.css';

// Fallbacks for the dashboard's Suspense boundaries. Each holds roughly the
// height of the block it stands in for, so the page does not jump on arrival.

/** One banner card: title, value, scale line. */
export function BannerCardSkeleton() {
  return (
    <Card>
      <div className={styles.banner}>
        <SkeletonLoader lines={3} height="20px" />
      </div>
    </Card>
  );
}

/** One audience card: title, value, sparkline, a few rows. */
export function AudienceCardSkeleton() {
  return (
    <Card>
      <div className={styles.audience}>
        <SkeletonLoader lines={5} height="20px" />
      </div>
    </Card>
  );
}

/** One indicator panel, standing in for all three until the read lands. */
export function IndicatorsSkeleton() {
  return (
    <div className={styles.panel}>
      <SkeletonLoader lines={6} height="28px" />
    </div>
  );
}

/** One routine tile. */
export function RoutineTileSkeleton() {
  return (
    <Card>
      <SkeletonLoader lines={4} height="18px" />
    </Card>
  );
}

/** The quick-add button row. */
export function QuickAddSkeleton() {
  return (
    <Card padding="sm">
      <SkeletonLoader lines={1} height="44px" />
    </Card>
  );
}
