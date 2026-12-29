import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import {
  formatCount,
  isTestList,
  issueBefore,
  issueDate,
  linkLabel,
  loadIssueStats,
  loadSubscriberChanges,
  rate,
  readAgo,
  shortDate,
  type IssueStats,
  type SubscriberChange,
} from '@/lib/newsletter/stats';
import styles from './NewsletterStats.module.css';

function deliveredLine(issue: IssueStats): string {
  if (issue.readError && issue.delivered === 0) return 'Figures not in yet';
  const test = isTestList(issue.listName);
  const delivered = `${formatCount(issue.delivered)} delivered`;
  return test ? `Test send to ${issue.listName ?? 'a test list'}, ${delivered}` : delivered;
}

export function IssueList({ issues, hrefFor, now }: { issues: IssueStats[]; hrefFor: (runId: string) => string; now: Date }) {
  const newest = issues.reduce<string | null>((max, i) => (max && max > i.readAt ? max : i.readAt), null);
  return (
    <section className={styles.card} aria-labelledby="sent-issues">
      <div className={styles.cardHead}>
        <h2 id="sent-issues" className={styles.cardTitle}>Sent issues</h2>
        {newest && <span className={styles.muted}>{readAgo(newest, now)}</span>}
      </div>
      {issues.length === 0 ? (
        <p className={styles.empty}>No issues sent yet. Figures show here within the hour after a send.</p>
      ) : (
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Issue</th>
              <th scope="col" className={styles.num}>Clicked</th>
              <th scope="col" className={styles.num}>Opened</th>
              <th scope="col" className={styles.num}>Unsub</th>
            </tr>
          </thead>
          <tbody>
            {issues.map((issue) => {
              return (
                <tr key={issue.runId}>
                  <th scope="row">
                    <Link href={hrefFor(issue.runId)} className={styles.issueLink}>
                      <span className={styles.issueDate}>{issueDate(issue.sentAt)}</span>
                      <span className={styles.secondary}>{deliveredLine(issue)}</span>
                    </Link>
                  </th>
                  <td className={styles.num}>{rate(issue.clicked, issue.delivered)}</td>
                  <td className={styles.num} data-quiet>
                    {rate(issue.opened, issue.delivered)}
                  </td>
                  <td className={styles.num} data-quiet>{formatCount(issue.unsubscribed)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function IssueDetail({ issue, backHref, now }: { issue: IssueStats; backHref: string; now: Date }) {
  const metrics = [
    { label: 'Clicked', value: rate(issue.clicked, issue.delivered), note: `${formatCount(issue.clicked)} ${issue.clicked === 1 ? 'person' : 'people'}` },
    { label: 'Opened', value: rate(issue.opened, issue.delivered), note: 'Apple Mail inflates this' },
    {
      label: 'Delivered',
      value: formatCount(issue.delivered),
      note: issue.blocked > 0 ? `${formatCount(issue.bounced)} bounced, ${formatCount(issue.blocked)} blocked` : `${formatCount(issue.bounced)} bounced`,
    },
    { label: 'Unsubscribed', value: formatCount(issue.unsubscribed), note: `${formatCount(issue.spam)} marked spam` },
  ];
  return (
    <section className={styles.card} aria-labelledby="issue-title">
      <Link href={backHref} className={styles.back}>
        <ChevronLeft size={16} strokeWidth={1.5} aria-hidden="true" />
        Sent issues
      </Link>
      <div>
        <h2 id="issue-title" className={styles.cardTitle}>{issueDate(issue.sentAt)}</h2>
        <p className={styles.secondary}>
          {issue.listName ? `Sent to ${issue.listName}` : 'Sent'}, {formatCount(issue.sent)} {issue.sent === 1 ? 'person' : 'people'} · {readAgo(issue.readAt, now)}
        </p>
        {issue.readError && <p className={styles.warning}>The last read didn&apos;t work: {issue.readError}</p>}
      </div>
      <dl className={styles.metrics}>
        {metrics.map((m) => (
          <div key={m.label} className={styles.metric}>
            <dt className={styles.secondary}>{m.label}</dt>
            <dd className={styles.metricValue}>{m.value}</dd>
            <dd className={styles.muted}>{m.note}</dd>
          </div>
        ))}
      </dl>
      <h3 className={styles.subTitle}>Most clicked links</h3>
      {issue.links.length === 0 ? (
        <p className={styles.empty}>No clicks yet.</p>
      ) : (
        <ol className={styles.links}>
          {issue.links.map((link) => (
            <li key={link.url} className={styles.linkRow}>
              <a href={link.url} target="_blank" rel="noreferrer noopener" className={styles.linkText}>
                {linkLabel(link.url)}
              </a>
              <span className={styles.secondary}>{formatCount(link.people)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function SubscriberChanges({ changes, issues }: { changes: SubscriberChange[]; issues: IssueStats[] }) {
  return (
    <section className={styles.card} aria-labelledby="subscriber-changes">
      <div className={styles.cardHead}>
        <h2 id="subscriber-changes" className={styles.cardTitle}>Subscriber changes</h2>
      </div>
      {changes.length === 0 ? (
        <p className={styles.empty}>No one has joined or left yet.</p>
      ) : (
        <ul className={styles.changes}>
          {changes.map((c) => {
            const after = c.kind === 'left' ? issueBefore(c.occurredAt, issues, c.listId) : null;
            return (
              <li key={`${c.email}-${c.kind}-${c.occurredAt}`} className={styles.change}>
                <span className={styles.email}>{c.email}</span>
                <span className={styles.changeSide}>
                  <span data-kind={c.kind} className={styles.kind}>{c.kind === 'joined' ? 'Joined' : 'Left'}</span>
                  <span className={styles.muted}>
                    {shortDate(c.occurredAt)}
                    {after?.sentAt ? `, after the ${shortDate(after.sentAt)} ${isTestList(after.listName) ? 'test send' : 'issue'}` : ''}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Sent issues and subscriber changes, or one issue when `issueId` names it. */
export async function NewsletterStats({
  issueId,
  hrefFor,
}: {
  issueId: string | null;
  hrefFor: (issueId: string | null) => string;
}) {
  const supabase = await createClient();
  const [issues, changes] = await Promise.all([loadIssueStats(supabase), loadSubscriberChanges(supabase)]);
  const now = new Date();
  const issue = issueId ? issues.find((i) => i.runId === issueId) : null;

  return (
    <div className={styles.pane}>
      <h1 className={styles.title}>The Treasury Block</h1>
      {issue ? (
        <IssueDetail issue={issue} backHref={hrefFor(null)} now={now} />
      ) : (
        <>
          <IssueList issues={issues} hrefFor={(id) => hrefFor(id)} now={now} />
          <SubscriberChanges changes={changes} issues={issues} />
        </>
      )}
    </div>
  );
}
