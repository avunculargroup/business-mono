import type { Brief } from '@platform/data';

/**
 * Pure helpers for the Brief as an edition. No arithmetic on served figures
 * happens here: these work on dates and on counts of rows, never on values.
 */

const TIME_ZONE = 'Australia/Melbourne';

function parts(iso: string, withYear: boolean): Record<string, string> | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const formatted = new Intl.DateTimeFormat('en-AU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: TIME_ZONE,
  }).formatToParts(date);
  return Object.fromEntries(formatted.map((part) => [part.type, part.value]));
}

/**
 * "Friday 11 December 2026", in Melbourne time.
 *
 * Assembled from parts rather than taken whole, because ICU builds disagree on
 * whether `en-AU` puts a comma after the weekday.
 */
export function editionDate(iso: string): string | null {
  const p = parts(iso, true);
  return p ? `${p['weekday']} ${p['day']} ${p['month']} ${p['year']}` : null;
}

/** "Friday 11 December", for the end of the edition. */
export function editionDay(iso: string): string | null {
  const p = parts(iso, false);
  return p ? `${p['weekday']} ${p['day']} ${p['month']}` : null;
}

/**
 * "10 Dec", for what a change is measured from.
 *
 * A date-only string ('2026-12-10') is a calendar day, not an instant, so it is
 * formatted as that day rather than shifted into Melbourne time — where UTC
 * midnight is still the same day, but a date-only observation has no time to
 * shift. A full timestamp is shown in Melbourne time, as elsewhere.
 */
export function shortDate(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(iso);
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-AU', {
      day: 'numeric',
      month: 'short',
      timeZone: dateOnly ? 'UTC' : TIME_ZONE,
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return `${p['day']} ${p['month']}`;
}

/**
 * The edition's own date, `YYYY-MM-DD` — the report's `as_of`, which is what
 * `brief.byDate` looks it up by. Taken from the string rather than through
 * Melbourne time: the live adapter serves the date itself, and shifting it
 * would send a reader to the day after the edition they clicked.
 */
export function editionKey(brief: Pick<Brief, 'publishedAt'>): string {
  return brief.publishedAt.slice(0, 10);
}

export function editionPath(brief: Pick<Brief, 'publishedAt'>): string {
  return `/editions/${editionKey(brief)}`;
}

/** "December 2026": the heading an archive groups editions under. */
export function editionMonth(brief: Pick<Brief, 'publishedAt'>): string {
  const [year, month] = editionKey(brief).split('-');
  const name = new Intl.DateTimeFormat('en-AU', { month: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(Number(year), Number(month) - 1, 1)),
  );
  return `${name} ${year}`;
}

/** A path segment that could name an edition. Anything else is a 404, not a query. */
export function isEditionKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * The masthead lede: the counts in words, with nothing said for a zero.
 *
 * "3 findings and 2 register changes", "1 finding". A quiet day reads
 * "A quiet day." Returns null when there is nothing to count, so the page
 * states nothing rather than "0 findings".
 */
export function editionLede(
  brief: Brief,
  changes: number,
): string | null {
  if (brief.isQuietDay) return 'A quiet day.';
  const items = [
    brief.findings.length > 0 ? plural(brief.findings.length, 'finding', 'findings') : null,
    changes > 0 ? plural(changes, 'register change', 'register changes') : null,
  ].filter((item): item is string => item !== null);
  return items.length > 0 ? `${items.join(' and ')}.` : null;
}

/**
 * The brief before this one: the greatest `publishedAt` strictly earlier.
 *
 * Chosen by date, never by array position, so the answer does not depend on
 * the order an adapter happens to return `recent` in.
 */
export function previousBrief(current: Brief, recent: Brief[]): Brief | null {
  const at = new Date(current.publishedAt).getTime();
  let best: Brief | null = null;
  for (const brief of recent) {
    const time = new Date(brief.publishedAt).getTime();
    if (!(time < at)) continue;
    if (best === null || time > new Date(best.publishedAt).getTime()) best = brief;
  }
  return best;
}

/**
 * "6:20 am on 24 December", in Melbourne time: the end of the window a quiet
 * news day covered.
 */
export function windowEnd(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-AU', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      day: 'numeric',
      month: 'long',
      timeZone: TIME_ZONE,
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return `${p['hour']}:${p['minute']} ${String(p['dayPeriod']).toLowerCase()} on ${p['day']} ${p['month']}`;
}
