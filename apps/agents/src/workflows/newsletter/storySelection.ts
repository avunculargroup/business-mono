// Story selection asks Rex for a structured shortlist with errorStrategy
// 'fallback'. When his answer doesn't match the schema, Mastra hands back the
// fallback (an empty shortlist) and sets usedFallbackValue. Left alone, that
// reads downstream as "no stories worth running", which hides a failed AI call
// as an empty week. This turns it back into an error the run reports.

export interface StructuredResult {
  usedFallbackValue?: boolean;
  finishReason?: string;
}

export function assertShortlistParsed(response: StructuredResult): void {
  if (!response.usedFallbackValue) return;
  const reason = response.finishReason ? ` (finish reason: ${response.finishReason})` : '';
  throw new Error(
    `Story selection failed: Rex's answer didn't match the shortlist format${reason}.`,
  );
}
