import type { LawItem, LawKind, LawStanding } from '@platform/data';
import { aliasPattern } from './glossary';

/**
 * Law and rulings: labels, and which entries a section of the Brief names.
 *
 * Entries link from the Brief the way glossary terms do, by their aliases,
 * matched as whole words with the glossary's rule for case. An entry's title
 * is not matched by itself: "Sole purpose test" is an alias where it should
 * link, and a case's short name ("Block Earner") is the alias a headline uses.
 */

export const KIND_LABEL: Record<LawKind, string> = {
  legislation: 'Legislation',
  ruling: 'Rulings',
  case: 'Cases',
};

/** One entry's kind, as its page names it. */
export const KIND_SINGULAR: Record<LawKind, string> = {
  legislation: 'Legislation',
  ruling: 'Ruling',
  case: 'Case',
};

export const STANDING_LABEL: Record<LawStanding, string> = {
  in_force: 'In force',
  not_yet_in_force: 'Not yet in force',
  repealed: 'Repealed',
  current: 'Current',
  under_appeal: 'Under appeal',
  overturned: 'Overturned',
  withdrawn: 'Withdrawn',
  superseded: 'Superseded',
};

/**
 * How a standing is drawn. `current` is law as it stands; `pending` is law
 * that is not settled yet; `ended` is law that no longer stands as published.
 */
export type StandingTone = 'current' | 'pending' | 'ended';

export const STANDING_TONE: Record<LawStanding, StandingTone> = {
  in_force: 'current',
  current: 'current',
  not_yet_in_force: 'pending',
  under_appeal: 'pending',
  repealed: 'ended',
  overturned: 'ended',
  withdrawn: 'ended',
  superseded: 'ended',
};

export function isLawKind(value: string | undefined): value is LawKind {
  return value === 'legislation' || value === 'ruling' || value === 'case';
}

export type LawChip = Pick<LawItem, 'slug' | 'title'>;

/**
 * The entries a section names, in the order `items` is given, each once. A
 * section with no text names none.
 */
export function lawEntriesFor(
  items: readonly LawItem[],
  section: { texts?: readonly string[] },
): LawChip[] {
  const texts = (section.texts ?? []).filter((text) => text.trim() !== '');
  if (texts.length === 0) return [];

  return items
    .filter((item) =>
      item.aliases
        .filter((alias) => alias.trim() !== '')
        .some((alias) => {
          const pattern = aliasPattern(alias);
          return texts.some((text) => pattern.test(text));
        }),
    )
    .map(({ slug, title }) => ({ slug, title }));
}

/** "17 Jun 2026" for a `YYYY-MM-DD` day, or null. Dates carry no time zone. */
export function lawDate(day: string | null): string | null {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  const name = MONTHS[month - 1];
  if (!name || date < 1 || date > 31) return null;
  return `${date} ${name} ${year}`;
}

/** Three letters, every month: en-AU's own short form writes June and Sept. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The entry's dated line: authority and date, as the index and the entry show it. */
export function datedLine(item: Pick<LawItem, 'authority' | 'datedOn' | 'kind'>): string {
  const date = lawDate(item.datedOn);
  if (!date) return item.authority;
  const verb = item.kind === 'legislation' ? 'assented to' : item.kind === 'ruling' ? 'issued' : 'decided';
  return `${item.authority} · ${verb} ${date}`;
}
