import { z } from 'zod';

// What Charlie returns for a Minute report: what the publisher calls it, a
// one-line summary and a few key points. The slug, publisher name and dates
// are set in code from the stored report, never by the model.
export const reportDraftSchema = z.object({
  kind: z.string().default(''),
  summary: z.string(),
  key_points: z.array(z.string()).default([]),
});

export type ReportDraft = z.infer<typeof reportDraftSchema>;
