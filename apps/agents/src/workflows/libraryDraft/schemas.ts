import { z } from 'zod';

// What Charlie returns for a Library entry: a title, the markdown body, and the
// regulatory references the sources name. The slug is made in code from the
// title, so it always fits the table's slug rule.
export const libraryDraftSchema = z.object({
  title: z.string(),
  body: z.string(),
  regulatory_references: z.array(z.string()).default([]),
});

export type LibraryDraft = z.infer<typeof libraryDraftSchema>;
