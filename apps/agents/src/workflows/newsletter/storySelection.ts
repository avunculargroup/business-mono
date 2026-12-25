// Story selection asks Rex for a structured shortlist with errorStrategy
// 'fallback'. When his answer doesn't match the schema, Mastra hands back the
// fallback (an empty shortlist) and sets usedFallbackValue. Left alone, that
// reads downstream as "no stories worth running", which hides a failed AI call
// as an empty week. This turns it back into an error the run reports.

export interface StructuredResult {
  usedFallbackValue?: boolean;
  finishReason?: string;
  text?: string;
}

export function assertShortlistParsed(response: StructuredResult): void {
  if (!response.usedFallbackValue) return;
  const reason = response.finishReason ? ` (finish reason: ${response.finishReason})` : '';
  throw new Error(
    `Story selection failed: Rex's answer didn't match the shortlist format${reason}.`,
  );
}

// What to log when a step can't use a model's answer, so the cause shows in the
// agents server's logs instead of having to be worked out after the fact.
const PREVIEW_CHARS = 4000;

export function answerPreview(response: StructuredResult): { finishReason?: string; answer?: string } {
  return {
    finishReason: response.finishReason,
    answer: typeof response.text === 'string' ? response.text.slice(0, PREVIEW_CHARS) : undefined,
  };
}

/** True when an editorial review carries a real 1-10 overall score. */
export function hasOverallScore(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const score = (value as { overall_score?: unknown }).overall_score;
  return typeof score === 'number' && Number.isFinite(score) && score >= 1;
}
