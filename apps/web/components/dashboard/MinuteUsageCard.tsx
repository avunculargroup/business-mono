import { Card } from '@platform/ui/Card';
import { StatusChip } from '@platform/ui/StatusChip';
import { daysAgo, getMinuteUsage, type MinuteUsage } from '@/lib/dashboard/minuteUsage';
import styles from './AudienceCards.module.css';

type ChipColor = 'neutral' | 'warning';

/** A state, not a delta: amber only when there are seats and none signed in this week. */
export function activityChip(usage: MinuteUsage): { label: string; color: ChipColor } | null {
  if (usage.activeSeats === 0) return null;
  return usage.signedIn7d > 0
    ? { label: 'Active this week', color: 'neutral' }
    : { label: 'Quiet this week', color: 'warning' };
}

/** Account rows by status. Paused, lapsed and cancelled share a row, and only show when there are any. */
export function accountRows(usage: MinuteUsage): { label: string; value: number }[] {
  const rows = [
    { label: 'Accounts active', value: usage.accountsActive },
    { label: 'Accounts invited', value: usage.accountsInvited },
  ];
  const other = usage.accountsTotal - usage.accountsActive - usage.accountsInvited;
  if (other > 0) rows.push({ label: 'Accounts paused or ended', value: other });
  return rows;
}

export function MinuteUsageView({ usage, now = new Date() }: { usage: MinuteUsage | null; now?: Date }) {
  if (!usage) {
    return (
      <Card>
        <h2 className={styles.title}>Minute</h2>
        <p className={styles.unavailable}>Usage unavailable</p>
      </Card>
    );
  }

  const chip = activityChip(usage);
  const last = daysAgo(usage.latestSignInAt, now);

  return (
    <Card>
      <div className={styles.header}>
        <h2 className={styles.title}>Minute</h2>
        {chip && <StatusChip label={chip.label} color={chip.color} />}
      </div>
      <div className={styles.value}>
        {usage.signedIn7d} of {usage.activeSeats}
      </div>
      <div className={styles.scale}>
        seats signed in this week{last ? ` · last sign-in ${last}` : ''}
      </div>
      <ul className={styles.rows}>
        <li className={styles.row}>
          <span className={styles.rowLabel}>Signed in, 30 days</span>
          <span className={styles.rowValue}>{usage.signedIn30d}</span>
        </li>
        {accountRows(usage).map((row) => (
          <li key={row.label} className={styles.row}>
            <span className={styles.rowLabel}>{row.label}</span>
            <span className={styles.rowValue}>{row.value}</span>
          </li>
        ))}
        <li className={styles.row}>
          <span className={styles.rowLabel}>Invites waiting</span>
          <span className={styles.rowValue}>{usage.invitesPending}</span>
        </li>
        <li className={styles.row}>
          <span className={styles.rowLabel}>Documents prepared, 30 days</span>
          <span className={styles.rowValue}>{usage.prepared30d}</span>
        </li>
      </ul>
    </Card>
  );
}

/** Seats, sign-ins and accounts, from Minute's own tables. */
export async function MinuteUsageCard() {
  return <MinuteUsageView usage={await getMinuteUsage()} />;
}
