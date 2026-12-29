/**
 * A director's own edit to the issue at the final review, from HQ. Chris asked
 * to "edit the content when it's in review stage" (28 Dec 2026). The edit
 * replaces one part's text as written: the intro, the outro, or a story's
 * heading and body. No model touches it. Pure, so it is unit-tested; the gate2
 * step applies it and reassembles the issue.
 */

import { countWords } from './assembly.js';
import type { z } from 'zod';
import type { Gate2Resume, ReviewedStory, introOutroSchema } from './schemas.js';

type IntroOutro = z.infer<typeof introOutroSchema>;

export interface IssueParts {
  reviewed: ReviewedStory[];
  introOutro: IntroOutro;
}

// Generous: a story runs to a few hundred words.
export const MAX_EDIT_CHARS = 20000;

/** The parts with the edit applied, or null when the edit doesn't fit them. */
export function applyIssueEdit(parts: IssueParts, edit: Gate2Resume): IssueParts | null {
  if (edit.decision !== 'edit' || !edit.part) return null;
  const body = (edit.body ?? '').replace(/\r\n/g, '\n').trim();
  if (body.length > MAX_EDIT_CHARS) return null;

  if (edit.part === 'intro' || edit.part === 'outro') {
    if (!body) return null;
    return { ...parts, introOutro: { ...parts.introOutro, [edit.part]: body } };
  }

  const idx = (edit.storyNumber ?? 0) - 1;
  const target = parts.reviewed[idx];
  if (!target || !body) return null;
  // A heading is one line; markdown heading marks come off.
  const title = (edit.title ?? '').replace(/\s+/g, ' ').replace(/^#+\s*/, '').trim() || target.title;
  // Figures still flagged are the ones the director's text kept.
  const figures = (target.unchecked_figures ?? []).filter((f) => body.includes(f));
  const { unchecked_figures: _dropped, ...rest } = target;
  void _dropped;
  const edited: ReviewedStory = { ...rest, title, body, word_count: countWords(body), ...(figures.length ? { unchecked_figures: figures } : {}) };
  return { ...parts, reviewed: parts.reviewed.map((s, i) => (i === idx ? edited : s)) };
}
