import type { LawItem } from '@platform/data';
import { STANDING_LABEL } from '../law';
import type { StoredLawCitation } from './store';

/**
 * What has happened to a cited entry since it was cited.
 *
 * Pure, and run on the device: the pack passes in the whole published list it
 * was given, and nothing about which entries it holds leaves the browser.
 *
 *   * `standing`: the entry is still listed and stands differently now, as
 *     when a case is overturned or a section commences;
 *   * `unlisted`: the entry is no longer in the list this edition is given,
 *     so the pack cannot say where it stands;
 *   * null: nothing a reader needs to know.
 *
 * A changed summary or a newer check date alone is not a change of standing,
 * and not flagged: the citation's words were true when cited.
 */
export type LawChange =
  | { kind: 'standing'; now: LawItem; line: string }
  | { kind: 'unlisted'; line: string }
  | null;

export function lawChange(
  citation: StoredLawCitation,
  current: ReadonlyMap<string, LawItem> | null,
): LawChange {
  // No list to compare with (a read failed): say nothing, rather than claim
  // every citation is gone.
  if (!current) return null;

  const now = current.get(citation.item.slug);
  if (!now) {
    return {
      kind: 'unlisted',
      line: 'No longer listed in Minute, so its standing cannot be shown.',
    };
  }
  if (now.standing !== citation.item.standing) {
    return {
      kind: 'standing',
      now,
      // The note says it best where there is one ("Overturned by the High
      // Court on 17 June 2026."); the label alone otherwise.
      line: now.standingNote ?? `Now ${STANDING_LABEL[now.standing].toLowerCase()}.`,
    };
  }
  return null;
}

/** The current list, keyed by slug, or null when it could not be read. */
export function lawIndex(items: readonly LawItem[] | null): ReadonlyMap<string, LawItem> | null {
  return items ? new Map(items.map((item) => [item.slug, item])) : null;
}
