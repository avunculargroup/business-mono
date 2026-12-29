import { createClient } from '@/lib/supabase/server';
import { PageHeader } from '@/components/app-shell/PageHeader';
import { describeFeedback, feedbackStats, type FeedbackRow } from '@/lib/clients/feedback';
import { FeedbackInbox, type InboxRow } from './FeedbackInbox';
import styles from './feedback.module.css';

/**
 * Minute feedback: every tap a subscriber made on the Brief or on Help and
 * feedback, newest first, with a status to move each one along.
 *
 * Taps only. Minute has no column for words; anything a subscriber writes
 * reaches the support address, and goes in Discovery's Feedback Repository
 * by hand. During early testing, ideas are logged and decided when it ends,
 * as the launch plan has it.
 */
export const dynamic = 'force-dynamic';

export default async function MinuteFeedbackPage() {
  const supabase = await createClient();

  const { data: rows, error } = await supabase
    .from('client_feedback')
    .select('id, kind, topic, rating, reasons, brief_id, status, created_at, account_id')
    .order('created_at', { ascending: false })
    .limit(300);

  const feedback: FeedbackRow[] = rows ?? [];
  const accountIds = [...new Set(feedback.map((row) => row.account_id))];
  const briefIds = [...new Set(feedback.map((row) => row.brief_id).filter((id): id is string => id !== null))];

  const [{ data: accounts }, { data: briefs }] = await Promise.all([
    accountIds.length
      ? supabase.from('client_accounts').select('id, display_name').in('id', accountIds)
      : Promise.resolve({ data: [] as Array<{ id: string; display_name: string }> }),
    briefIds.length
      ? supabase.from('market_reports').select('id, as_of').in('id', briefIds)
      : Promise.resolve({ data: [] as Array<{ id: string; as_of: string }> }),
  ]);

  const accountName = new Map((accounts ?? []).map((one) => [one.id, one.display_name]));
  const briefDate = new Map((briefs ?? []).map((one) => [one.id, one.as_of]));

  const inbox: InboxRow[] = feedback.map((row) => ({
    id: row.id,
    kind: row.kind,
    status: row.status,
    createdAt: row.created_at,
    account: accountName.get(row.account_id) ?? 'Unknown account',
    ...describeFeedback(row, row.brief_id ? (briefDate.get(row.brief_id) ?? null) : null),
  }));

  const stats = feedbackStats(feedback, new Date());

  return (
    <>
      <PageHeader title="Minute feedback" backHref="/clients" backLabel="Subscribers" />
      <div className={styles.container}>
        <p className={styles.intro}>
          Taps from the Brief and from Help and feedback in Minute. Emails to the support address
          are logged in Discovery&rsquo;s Feedback Repository.
        </p>

        {error ? <p className={styles.readError}>Feedback could not be loaded: {error.message}</p> : null}

        <dl className={styles.stats}>
          <div className={styles.stat}>
            <dt>New this week</dt>
            <dd>{stats.newThisWeek}</dd>
          </div>
          <div className={styles.stat}>
            <dt>Rated useful</dt>
            <dd>{stats.usefulShare === null ? '–' : `${stats.usefulShare}%`}</dd>
          </div>
          <div className={styles.stat}>
            <dt>Open problems</dt>
            <dd>{stats.openProblems}</dd>
          </div>
          <div className={styles.stat}>
            <dt>Ideas logged</dt>
            <dd>{stats.ideasLogged}</dd>
          </div>
        </dl>

        <FeedbackInbox rows={inbox} />
      </div>
    </>
  );
}
