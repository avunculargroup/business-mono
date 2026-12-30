import type { ClientReport } from '@platform/data';
import { lawDate } from './law';

/**
 * Reports: when one counts as new, how its date and format read, and how the
 * Reports page groups them.
 */

/** A report stays new for two days after it is published in Minute. */
export const NEW_FOR_MS = 2 * 86_400_000;

/** How many reports the Brief shows. A phone shows one fewer, in CSS. */
export const BRIEF_REPORTS = 5;

export function isNewReport(report: Pick<ClientReport, 'addedAt'>, now: Date): boolean {
  const added = Date.parse(report.addedAt);
  if (Number.isNaN(added)) return false;
  const age = now.getTime() - added;
  return age >= 0 && age < NEW_FOR_MS;
}

/** The date a report shows: the publisher's when it gave one, else the day Minute added it. */
export function reportDate(report: Pick<ClientReport, 'publishedOn' | 'addedAt'>): string | null {
  return lawDate(report.publishedOn) ?? lawDate(melbourneDay(report.addedAt));
}

/** "Web page", or "PDF · 64 pages". */
export function formatLine(report: Pick<ClientReport, 'format' | 'pageCount'>): string {
  if (report.format === 'html') return 'Web page';
  if (report.pageCount === null) return 'PDF';
  return `PDF · ${report.pageCount} ${report.pageCount === 1 ? 'page' : 'pages'}`;
}

/** The line under a report's title: publisher, kind and date. */
export function metaLine(report: Pick<ClientReport, 'publisherName' | 'kind' | 'publishedOn' | 'addedAt'>): string {
  const date = reportDate(report);
  return [report.publisherName, report.kind, date].filter(Boolean).join(' · ');
}

/** `YYYY-MM-DD` in Melbourne, the day a subscriber would call it. */
export function melbourneDay(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Australia/Melbourne',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return `${p['year']}-${p['month']}-${p['day']}`;
}

/**
 * The Reports page's groups, in list order: the past seven days, then one
 * group a month. A group with no report is not made.
 */
export function groupReports(
  reports: readonly ClientReport[],
  now: Date,
): Array<{ key: string; title: string; reports: ClientReport[] }> {
  const groups: Array<{ key: string; title: string; reports: ClientReport[] }> = [];
  const weekAgo = now.getTime() - 7 * 86_400_000;

  for (const report of reports) {
    const added = Date.parse(report.addedAt);
    const day = melbourneDay(report.addedAt);
    const key = !Number.isNaN(added) && added >= weekAgo ? 'week' : (day?.slice(0, 7) ?? 'earlier');
    let group = groups.find((one) => one.key === key);
    if (!group) {
      group = { key, title: groupTitle(key), reports: [] };
      groups.push(group);
    }
    group.reports.push(report);
  }
  return groups;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function groupTitle(key: string): string {
  if (key === 'week') return 'This week';
  const match = /^(\d{4})-(\d{2})$/.exec(key);
  if (!match) return 'Earlier';
  return `${MONTH_NAMES[Number(match[2]) - 1]} ${match[1]}`;
}

/** Each publisher with a report, and how many, A to Z. */
export function publishersOf(reports: readonly ClientReport[]): Array<{ name: string; count: number }> {
  const counts = new Map<string, number>();
  for (const report of reports) counts.set(report.publisherName, (counts.get(report.publisherName) ?? 0) + 1);
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
