/**
 * Every page under `app/(app)` has a loading screen of its own shape.
 *
 * `app/(app)/loading.tsx` draws the dashboard's placeholders, so a page that
 * falls through to it would load looking like the dashboard. Before December
 * 2026 that fallback was a generic table, and half the app's pages borrowed
 * it: a news article or a deck grid loaded as six table rows and then turned
 * into something else. A new page needs a `loading.tsx` in its own folder, or
 * in a folder between it and `(app)` whose shape also fits it.
 */
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const APP_GROUP = import.meta.dirname;

function pages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return pages(path);
    return entry.name === 'page.tsx' ? [path] : [];
  });
}

/** The nearest loading.tsx between a page and (app), not counting (app)'s own. */
function ownLoading(page: string): string | null {
  for (let dir = dirname(page); dir !== APP_GROUP; dir = dirname(dir)) {
    if (existsSync(join(dir, 'loading.tsx'))) return dir;
  }
  return null;
}

describe('loading screens', () => {
  const nested = pages(APP_GROUP).filter((page) => dirname(page) !== APP_GROUP);

  it('finds the pages', () => {
    expect(nested.length).toBeGreaterThan(50);
  });

  it('gives every page other than the dashboard its own loading.tsx', () => {
    const missing = nested
      .filter((page) => ownLoading(page) === null)
      .map((page) => relative(APP_GROUP, dirname(page)).split(sep).join('/'));

    expect(missing).toEqual([]);
  });
});
