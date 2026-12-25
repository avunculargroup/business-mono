import { PageHeader } from '@/components/app-shell/PageHeader';
import { OpenTasksCardSkeleton } from '@/components/dashboard/OpenTasksCard';
import {
  BannerCardSkeleton,
  IndicatorsSkeleton,
  QuickAddSkeleton,
  RoutineTileSkeleton,
} from '@/components/dashboard/DashboardSkeletons';
import styles from './dashboard.module.css';

// The dashboard's loading screen. Every other page under (app) has a
// loading.tsx of its own (see loading.test.ts), so this one only ever stands
// in for the dashboard, and it draws exactly the fallbacks the page streams
// behind its Suspense boundaries. The swap from here to the page is then
// invisible, where the generic table that stood here before showed one
// loading screen and then a different one.
//
// It also keeps Next.js prefetching the dashboard: a dynamic route with no
// loading boundary is not prefetched, so a click would look dead.
export default function Loading() {
  return (
    <>
      <PageHeader title="Dashboard" logoOnMobile />
      <div className={styles.loading}>
        <div className={styles.banner}>
          {[0, 1, 2, 3, 4].map((i) => (
            <BannerCardSkeleton key={i} />
          ))}
        </div>
        <IndicatorsSkeleton />
        <div className={styles.grid}>
          <div className={styles.left}>
            <OpenTasksCardSkeleton />
          </div>
          <div className={styles.right}>
            <RoutineTileSkeleton />
            <QuickAddSkeleton />
          </div>
        </div>
      </div>
    </>
  );
}
