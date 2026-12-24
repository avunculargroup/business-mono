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
    }),
  ),
});
export type HeadlineVerdicts = z.infer<typeof headlineVerdictsSchema>;

export interface TitleVerdict {
  complianceClass: ComplianceClass | null;
  notes: string;
  verdict: 'neutral' | 'withheld';
}

export const CLASSIFICATION_UNAVAILABLE = 'Classification unavailable';

export function buildClassifyPrompt(titles: Array<{ title: string; publisher: string }>): string {
  const lines = titles.map((t, i) => `${i}. "${t.title}" (${t.publisher})`).join('\n');
  return `Classify each third-party news headline below as it would read when shown, attributed and unaltered, to an Australian CFO or SMSF trustee in a paid information service that gives no financial advice.

Do not judge whether the story is true, important or on-brand. Judge only how the headline reads.

Classes:
- neutral: reports what happened.
- valuation_adjacent: predicts or implies a price direction, a target or a valuation call.
- advice_adjacent: tells the reader to buy, sell, hold or act.
- solvency_adjacent: claims or implies a named custodian, exchange or provider is failing or unsafe.

Return one verdict for every index, with a short note for any class other than neutral.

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
    };
  }
  return out;
}
