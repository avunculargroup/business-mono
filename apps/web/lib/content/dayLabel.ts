import { DEFAULT_TIMEZONE, dayBoundsInTz } from '@platform/shared';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole calendar days between two instants in `tz`. DST-safe: it compares day starts. */
export function calendarDaysBetween(iso: string, now: Date, tz: string = DEFAULT_TIMEZONE): number {
  const then = dayBoundsInTz(tz, new Date(iso)).start.getTime();
  const today = dayBoundsInTz(tz, now).start.getTime();
  return Math.round((today - then) / DAY_MS);
}

/**
 * The inbox's day heading: "Today", "Yesterday", then "Sat 28 Nov", with the
 * year added once it is not this year's. Days are Melbourne's, because that is
 * where the drafts are read and Charlie's 06:40 run lands.
 */
export function dayLabel(iso: string, now: Date, tz: string = DEFAULT_TIMEZONE): string {
  const days = calendarDaysBetween(iso, now, tz);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';

  const parts = (date: Date) =>
    Object.fromEntries(
      new Intl.DateTimeFormat('en-AU', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
        .formatToParts(date)
        .map((p) => [p.type, p.value]),
    ) as Record<'weekday' | 'day' | 'month' | 'year', string>;

  const date = parts(new Date(iso));
  const label = `${date.weekday} ${date.day} ${date.month}`;
  return date.year === parts(now).year ? label : `${label} ${date.year}`;
}

/** True when `iso` falls on the same Melbourne day as `now`. Drives the freshness dot. */
export function isToday(iso: string, now: Date, tz: string = DEFAULT_TIMEZONE): boolean {
  return calendarDaysBetween(iso, now, tz) === 0;
}

/** A row's age, short enough for a mono column: "12m", "5h", "3d", "6w". */
export function ageLabel(iso: string, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 60000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7 * 8) return days < 14 ? `${days}d` : `${Math.floor(days / 7)}w`;
  return `${Math.floor(days / 30)}mo`;
}
