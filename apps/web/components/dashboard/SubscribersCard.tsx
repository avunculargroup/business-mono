import { Card } from '@platform/ui/Card';
import { StatusChip } from '@platform/ui/StatusChip';
import {
  getMailjetSubscribers,
  mailjetConfigFromEnv,
  type ListSummary,
} from '@/lib/dashboard/mailjetSubscribers';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import {
  NEWSLETTER_STATS_ITEM,
  latestRealIssue,
  loadIssueStats,
  rate,
  shortDate,
  type IssueStats,
} from '@/lib/newsletter/stats';
import { AudienceSparkline } from './AudienceSparkline';
import styles from './AudienceCards.module.css';

const count = new Intl.NumberFormat('en-AU');

/** Net change across every list this week, as an uncoloured chip. Null when nothing moved. */
export function netChip(lists: readonly ListSummary[]): { label: string; color: 'neutral' } | null {
  const net = lists.reduce((sum, list) => sum + list.joined7d - list.left7d, 0);
  if (net === 0) return null;
  return { label: `${net > 0 ? '+' : ''}${net} this week`, color: 'neutral' };
}

/** "2 joined, 1 left this week", or "No change this week". */
export function changeLine(list: ListSummary): string {
  if (list.joined7d === 0 && list.left7d === 0) return 'No change this week';
  const parts: string[] = [];
  if (list.joined7d > 0) parts.push(`${list.joined7d} joined`);
  if (list.left7d > 0) parts.push(`${list.left7d} left`);
  return `${parts.join(', ')} this week`;
}

/** Where the dashboard's last-issue line opens: sent issues, on the Content page. */
export const STATS_HREF = `/content?stage=published&item=${NEWSLETTER_STATS_ITEM}`;

/** "Last issue, 5 Jan" and its click and open rates, from the figures the agents saved. */
export function LastIssueLine({ issue }: { issue: IssueStats }) {
  return (
    <Link href={STATS_HREF} className={styles.row}>
      <span className={styles.rowLabel}>Last issue, {shortDate(issue.sentAt!)}</span>
      <span className={styles.rowValue}>
        {rate(issue.clicked, issue.delivered)} clicked · {rate(issue.opened, issue.delivered)} opened
      </span>
    </Link>
  );
}

export function SubscribersView({
  lists,
  configured,
  lastIssue = null,
}: {
  lists: ListSummary[] | null;
  configured: boolean;
  lastIssue?: IssueStats | null;
}) {
  if (!lists) {
    return (
      <Card>
        <h2 className={styles.title}>Subscribers</h2>
        <p className={styles.unavailable}>{configured ? 'Subscribers unavailable' : 'Not connected to Mailjet yet'}</p>
      </Card>
    );
  }

  const chip = netChip(lists);

  return (
    <Card>
      <div className={styles.header}>
        <h2 className={styles.title}>Subscribers</h2>
        {chip && <StatusChip label={chip.label} color={chip.color} />}
      </div>
      {lists.map((list) => (
        <section key={list.name} className={styles.list} aria-label={list.name}>
          <div className={styles.listName}>{list.name}</div>
          <div className={styles.value}>{count.format(list.subscribers)}</div>
          <div className={styles.scale}>{changeLine(list)}</div>
          <AudienceSparkline series={list.daily} />
        </section>
      ))}
      {lastIssue && (
        <ul className={styles.rows}>
          <li>
            <LastIssueLine issue={lastIssue} />
          </li>
        </ul>
      )}
    </Card>
  );
}

/** The Treasury Block and the Minute waitlist, from Mailjet. */
export async function SubscribersCard() {
  const config = mailjetConfigFromEnv();
  const [lists, issues] = await Promise.all([
    getMailjetSubscribers(config),
    createClient().then((supabase) => loadIssueStats(supabase, 10)).catch(() => []),
  ]);
  return <SubscribersView lists={lists} configured={config !== null} lastIssue={latestRealIssue(issues)} />;
}
