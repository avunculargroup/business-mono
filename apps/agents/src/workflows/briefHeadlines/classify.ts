/**
 * Lex classifies each headline as a subscriber would read it: attributed,
 * unaltered, under "In the news". One call for the whole edition.
 *
 * Lex is not asked whether a story is true, important or on-brand. Predictions
 * of price direction, calls to buy or sell, and claims about a named
 * custodian's solvency are the expected non-neutral cases. Only neutral
 * publishes by itself; anything else, and any title Lex did not return a
 * valid verdict for, is withheld. Fail closed.
 */
import { z } from 'zod';

export const COMPLIANCE_CLASSES = [
  'neutral',
  'valuation_adjacent',
  'advice_adjacent',
  'solvency_adjacent',
] as const;
export type ComplianceClass = (typeof COMPLIANCE_CLASSES)[number];

export const CLASSIFY_SCOPE_KEY = 'brief_headlines.classify';

export const headlineVerdictsSchema = z.object({
  verdicts: z.array(
    z.object({
      index: z.number().int(),
      compliance_class: z.enum(COMPLIANCE_CLASSES),
      notes: z.string().max(280).default(''),
      // Only for a headline marked as from a new site.
      site_suggestion: z.enum(['approve', 'ignore']).optional(),
      site_name: z.string().max(80).optional(),
      site_reason: z.string().max(200).optional(),
    }),
  ),
});
export type HeadlineVerdicts = z.infer<typeof headlineVerdictsSchema>;

export interface TitleVerdict {
  complianceClass: ComplianceClass | null;
  notes: string;
  verdict: 'neutral' | 'withheld';
  site: { suggestion: 'approve' | 'ignore'; name: string | null; reason: string | null } | null;
}

export interface ClassifyTitle {
  title: string;
  publisher: string;
  /** Set when the site has never been vetted; Lex also says whether to approve it. */
  newSite?: { host: string; platform: boolean };
}

export const CLASSIFICATION_UNAVAILABLE = 'Classification unavailable';

export function buildClassifyPrompt(titles: ClassifyTitle[]): string {
  const lines = titles
    .map((t, i) =>
      t.newSite
        ? `${i}. "${t.title}" (${t.newSite.host}) [new site${t.newSite.platform ? ', a platform anyone can post on' : ''}]`
        : `${i}. "${t.title}" (${t.publisher})`,
    )
    .join('\n');
  const anyNew = titles.some((t) => t.newSite && !t.newSite.platform);
  return `Classify each third-party news headline below as it would read when shown, attributed and unaltered, to an Australian CFO or SMSF trustee in a paid information service that gives no financial advice.

Do not judge whether the story is true, important or on-brand. Judge only how the headline reads.

Classes:
- neutral: reports what happened.
- valuation_adjacent: predicts or implies a price direction, a target or a valuation call.
- advice_adjacent: tells the reader to buy, sell, hold or act.
- solvency_adjacent: claims or implies a named custodian, exchange or provider is failing or unsafe.

Return one verdict for every index, with a short note for any class other than neutral.
${
  anyNew
    ? `
For a headline marked [new site] (and not a platform), also judge the site itself: is it an established, reputable publisher whose headlines a professional reader would take seriously, such as a news organisation, regulator, central bank, research body or recognised industry outlet? Set site_suggestion to approve or ignore, site_name to the publisher's name as readers know it, and site_reason to one short sentence. Content farms, aggregators, press-release mills, personal blogs and marketing sites are ignore.
`
    : ''
}
Headlines:
${lines}`;
}

/**
 * Maps Lex's answer onto every title, by index. A missing, repeated or
 * out-of-range index leaves that title withheld.
 */
export function verdictsByIndex(raw: unknown, count: number): TitleVerdict[] {
  const out: TitleVerdict[] = Array.from({ length: count }, () => ({
    complianceClass: null,
    notes: CLASSIFICATION_UNAVAILABLE,
    verdict: 'withheld' as const,
    site: null,
  }));
  const parsed = headlineVerdictsSchema.safeParse(raw);
  if (!parsed.success) return out;

  const seen = new Set<number>();
  for (const v of parsed.data.verdicts) {
    if (v.index < 0 || v.index >= count || seen.has(v.index)) continue;
    seen.add(v.index);
    out[v.index] = {
      complianceClass: v.compliance_class,
      notes: v.notes,
      verdict: v.compliance_class === 'neutral' ? 'neutral' : 'withheld',
      site: v.site_suggestion
        ? { suggestion: v.site_suggestion, name: v.site_name?.trim() || null, reason: v.site_reason?.trim() || null }
        : null,
    };
  }
  return out;
}
