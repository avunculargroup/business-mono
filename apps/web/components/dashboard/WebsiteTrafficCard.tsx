import { Card } from '@platform/ui/Card';
import { StatusChip } from '@platform/ui/StatusChip';
import {
  changeChip,
  getWebsiteTraffic,
  websiteConfigFromEnv,
  type WebsiteTraffic,
} from '@/lib/dashboard/websiteTraffic';
import { AudienceSparkline } from './AudienceSparkline';
import styles from './AudienceCards.module.css';

const count = new Intl.NumberFormat('en-AU');

export function WebsiteTrafficView({ traffic, configured }: { traffic: WebsiteTraffic | null; configured: boolean }) {
  if (!traffic) {
    return (
      <Card>
        <h2 className={styles.title}>Website</h2>
        <p className={styles.unavailable}>{configured ? 'Traffic unavailable' : 'Not connected to Vercel yet'}</p>
      </Card>
    );
  }

  const chip = changeChip(traffic.week.visitors, traffic.priorWeek.visitors);

  return (
    <Card>
      <div className={styles.header}>
        <h2 className={styles.title}>Website</h2>
        {chip && <StatusChip label={chip.label} color={chip.color} />}
      </div>
      <div className={styles.value}>{count.format(traffic.week.visitors)}</div>
      <div className={styles.scale}>
        visitors in the last 7 days · {count.format(traffic.week.pageviews)} page views
      </div>
      <AudienceSparkline series={traffic.daily} />
      {traffic.topPages.length > 0 && (
        <ul className={styles.rows} aria-label="Top pages this week">
          {traffic.topPages.map((page) => (
            <li key={page.path} className={styles.row}>
              <span className={styles.rowLabel}>{page.path}</span>
              <span className={styles.rowValue}>{count.format(page.visitors)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** bitcointreasurysolutions.com.au, from Vercel Web Analytics. */
export async function WebsiteTrafficCard() {
  const config = websiteConfigFromEnv();
  const traffic = await getWebsiteTraffic(config);
  return <WebsiteTrafficView traffic={traffic} configured={config !== null} />;
}
