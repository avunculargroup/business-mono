import type { GlossaryCategory, GlossaryTerm } from '@platform/data';

/**
 * Which glossary terms a section of the Brief uses.
 *
 * Two ways in, and both are read off what the section already shows, so
 * nothing about an edition is stored. A finding or an indicator carries the
 * findings engine's metric key, and an entry that lists that key always links:
 * the Mayer Multiple finding points at the Mayer Multiple entry whatever its
 * sentence says. Headlines and the Report are prose, and link when they use
 * one of an entry's aliases as a whole word. A headline's story summary is
 * matched the same way, but inside the database, because the summary is BTS's
 * internal text: it arrives here as slugs only (`BriefHeadline.glossarySlugs`).
 *
 * An alias with no lowercase letter (CPI, M2, ECDSA) is matched in its exact
 * case, because "cpi" inside a URL slug or "m2" in a product code is not the
 * term. Any other alias is matched in any case, so a headline that opens with
 * "Quantum" still finds "quantum".
 */

export type GlossaryChip = Pick<GlossaryTerm, 'slug' | 'term'>;

const WORD = '[\\p{L}\\p{N}]';

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function aliasPattern(alias: string): RegExp {
  const exactCase = !/\p{Ll}/u.test(alias);
  return new RegExp(`(?<!${WORD})${escape(alias)}(?!${WORD})`, exactCase ? 'u' : 'iu');
}

/** True when any of `texts` uses one of the term's aliases, or the term itself. */
export function mentions(texts: readonly string[], term: GlossaryTerm): boolean {
  const words = [term.term, ...term.aliases].filter((word) => word.trim() !== '');
  return words.some((word) => {
    const pattern = aliasPattern(word);
    return texts.some((text) => pattern.test(text));
  });
}

/**
 * The terms a section uses, in the order `terms` is given (A to Z from the
 * repository), each once.
 */
export function glossaryTermsFor(
  terms: readonly GlossaryTerm[],
  section: {
    texts?: readonly string[];
    metricKeys?: readonly (string | undefined)[];
    /** Slugs matched already, where the text is not ours to show (a story's summary). */
    slugs?: readonly string[];
  },
): GlossaryChip[] {
  const keys = new Set((section.metricKeys ?? []).filter((key): key is string => Boolean(key)));
  const texts = (section.texts ?? []).filter((text) => text.trim() !== '');
  const slugs = new Set(section.slugs ?? []);

  return terms
    .filter(
      (term) =>
        slugs.has(term.slug)
        || term.metricKeys.some((key) => keys.has(key))
        || (texts.length > 0 && mentions(texts, term)),
    )
    .map(({ slug, term }) => ({ slug, term }));
}

/** "20 Dec 2026", in Melbourne time, or null for a date that does not parse. */
export function checkedDate(iso: string): string | null {
  const date = new Date(iso);
  if (!iso || Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-AU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Australia/Melbourne',
  }).format(date);
}

/** How each category reads as a heading. */
export const CATEGORY_LABEL: Record<GlossaryCategory, string> = {
  indicators: 'Indicators',
  bitcoin: 'Bitcoin',
  macro: 'Economy',
  treasury: 'Treasury',
};
