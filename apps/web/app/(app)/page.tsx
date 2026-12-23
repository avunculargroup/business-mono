import { Suspense } from 'react';
import { PageHeader } from '@/components/app-shell/PageHeader';
import { FearGreedIndicator } from '@/components/dashboard/FearGreedIndicator';
import { BitcoinPriceAUD } from '@/components/dashboard/BitcoinPriceAUD';
import { BitcoinPriceUSD } from '@/components/dashboard/BitcoinPriceUSD';
import { BlockHeight } from '@/components/dashboard/BlockHeight';
import { OpenRouterCredits } from '@/components/dashboard/OpenRouterCredits';
import { WebsiteTrafficCard } from '@/components/dashboard/WebsiteTrafficCard';
import { SubscribersCard } from '@/components/dashboard/SubscribersCard';
import { MinuteUsageCard } from '@/components/dashboard/MinuteUsageCard';
import { DashboardIndicators } from '@/components/dashboard/DashboardIndicators';
import { OpenTasksCard, OpenTasksCardSkeleton } from '@/components/dashboard/OpenTasksCard';
import { DashboardRoutines } from '@/components/dashboard/DashboardRoutines';
import { QuickAddCard } from '@/components/dashboard/QuickAddCard';
import {
  AudienceCardSkeleton,
  BannerCardSkeleton,
  IndicatorsSkeleton,
  QuickAddSkeleton,
  RoutineTileSkeleton,
} from '@/components/dashboard/DashboardSkeletons';
import styles from './dashboard.module.css';

// Synchronous on purpose: the header and grid paint at once, and every block
// streams in behind its own boundary. Each banner card has its own, because
// they call outside APIs with 5 s timeouts and one slow provider must cost one
// card, not the row.
export default function DashboardPage() {
  return (
    <>
      <PageHeader title="Dashboard" logoOnMobile />
      <div className={styles.banner}>
        <Suspense fallback={<BannerCardSkeleton />}>
          <FearGreedIndicator />
        </Suspense>
        <Suspense fallback={<BannerCardSkeleton />}>
          <BitcoinPriceAUD />
        </Suspense>
        <Suspense fallback={<BannerCardSkeleton />}>
          <BitcoinPriceUSD />
        </Suspense>
        <Suspense fallback={<BannerCardSkeleton />}>
          <BlockHeight />
        </Suspense>
        <Suspense fallback={<BannerCardSkeleton />}>
          <OpenRouterCredits />
        </Suspense>
      </div>
      {/* Audience: who is reading. Same one-boundary-per-card rule as the banner,
          since two of the three call outside APIs. */}
      <div className={styles.audience}>
        <Suspense fallback={<AudienceCardSkeleton />}>
          <WebsiteTrafficCard />
        </Suspense>
        <Suspense fallback={<AudienceCardSkeleton />}>
          <SubscribersCard />
        </Suspense>
        <Suspense fallback={<AudienceCardSkeleton />}>
          <MinuteUsageCard />
        </Suspense>
      </div>
      <Suspense fallback={<IndicatorsSkeleton />}>
        <DashboardIndicators />
      </Suspense>
      <div className={styles.grid}>
        <div className={styles.left}>
          <Suspense fallback={<OpenTasksCardSkeleton />}>
            <OpenTasksCard />
          </Suspense>
        </div>

        <div className={styles.right}>
          <Suspense fallback={<RoutineTileSkeleton />}>
            <DashboardRoutines />
          </Suspense>
          <Suspense fallback={<QuickAddSkeleton />}>
            <QuickAddCard />
          </Suspense>
        </div>
      </div>
    </>
  );
}
