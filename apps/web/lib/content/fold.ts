/** LinkedIn's feed collapses a post behind "…see more" at about this many characters. */
export const LINKEDIN_FOLD_CHARS = 210;

/**
 * Where LinkedIn's "see more" cuts the post: the last space at or before
 * {@link LINKEDIN_FOLD_CHARS}, so the fold never splits a word. Null when the
 * post fits above the fold, or when there is no space to break at.
 *
 * The editor measures where this index falls on screen and draws the fold
 * there; nothing is ever inserted into the text.
 */
export function foldIndex(body: string, limit: number = LINKEDIN_FOLD_CHARS): number | null {
  if (body.length <= limit) return null;
  const head = body.slice(0, limit + 1);
  const cut = Math.max(head.lastIndexOf(' '), head.lastIndexOf('\n'));
  return cut > 0 ? cut : null;
}
