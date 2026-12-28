/**
 * The pictures an issue's feature image can be picked from (28 Dec 2026,
 * Chris: "choose from all available images that were related to the stories
 * that contributed to the content").
 *
 * When the issue reaches review, every news item behind its approved stories
 * (each story's source_ids, and the pages its research read) that has a
 * picture is listed on the run, in story order, one entry per picture. HQ
 * shows them as a gallery and the director picks one, or none. Nothing here
 * goes into the issue by itself.
 */

import { createLogger } from '../../lib/logger.js';
import type { ResearchNote, ReviewedStory, StoryCandidate } from './schemas.js';

const log = createLogger('newsletter-feature-images');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = { from: (table: string) => any };

/** Enough for a gallery to scan; a bound so a long research list can't flood it. */
export const MAX_FEATURE_IMAGE_OPTIONS = 24;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface FeatureImageOption {
  image_url: string;
  story_id: string;
  story_title: string;
  source_title: string | null;
  source_url: string | null;
  /** Who published it, for the credit under the picture ("The Block"). */
  source_name: string | null;
}

export interface NewsImageRow {
  id: string;
  url: string | null;
  title: string | null;
  image_url: string | null;
  source_name?: string | null;
}

/** A picture's address, when it is one a mail app can load: https, a real host. */
export function usableImageUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:' || !url.hostname.includes('.')) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** The news ids and page addresses behind each story, in issue order. */
export function storySources(
  stories: StoryCandidate[],
  researchNotes: ResearchNote[],
): Array<{ story_id: string; ids: string[]; urls: string[] }> {
  const notes = new Map(researchNotes.map((n) => [n.story_id, n]));
  return stories.map((story) => ({
    story_id: story.story_id,
    ids: story.source_ids.filter((id) => UUID.test(id)),
    urls: [
      ...(story.source_links ?? []).map((l) => l.url),
      ...(notes.get(story.story_id)?.sources ?? []).map((s) => s.url),
    ].filter(Boolean),
  }));
}

/**
 * The gallery: each story's pictures in turn, the story's own news items
 * first, then the pages its research read. A picture shown under an earlier
 * story isn't listed again.
 */
export function buildFeatureImageOptions(args: {
  stories: StoryCandidate[];
  researchNotes: ResearchNote[];
  reviewed: ReviewedStory[];
  rows: NewsImageRow[];
}): FeatureImageOption[] {
  const titles = new Map(args.reviewed.map((r) => [r.story_id, r.title]));
  const byId = new Map(args.rows.map((r) => [r.id, r]));
  const byUrl = new Map(args.rows.filter((r) => r.url).map((r) => [r.url!, r]));
  const seen = new Set<string>();
  const options: FeatureImageOption[] = [];

  for (const source of storySources(args.stories, args.researchNotes)) {
    const story = args.stories.find((s) => s.story_id === source.story_id)!;
    const rows = [
      ...source.ids.map((id) => byId.get(id)),
      ...source.urls.map((url) => byUrl.get(url)),
    ].filter((r): r is NewsImageRow => !!r);
    for (const row of rows) {
      const image = usableImageUrl(row.image_url);
      if (!image || seen.has(image)) continue;
      seen.add(image);
      options.push({
        image_url: image,
        story_id: source.story_id,
        story_title: titles.get(source.story_id) ?? story.working_title,
        source_title: row.title?.trim() || null,
        source_url: row.url,
        source_name: row.source_name?.trim() || null,
      });
      if (options.length === MAX_FEATURE_IMAGE_OPTIONS) return options;
    }
  }
  return options;
}

/**
 * List the gallery on the run. Best-effort: a failed read or write leaves the
 * review as it was, and HQ falls back to the issue's own links.
 */
export async function saveFeatureImageOptions(
  db: AnyClient,
  runId: string,
  args: { stories: StoryCandidate[]; researchNotes: ResearchNote[]; reviewed: ReviewedStory[] },
): Promise<FeatureImageOption[] | null> {
  try {
    const sources = storySources(args.stories, args.researchNotes);
    const ids = [...new Set(sources.flatMap((s) => s.ids))];
    const urls = [...new Set(sources.flatMap((s) => s.urls))];
    const rows: NewsImageRow[] = [];
    if (ids.length > 0) {
      const { data, error } = await db.from('news_items').select('id, url, title, image_url, source_name').in('id', ids);
      if (error) throw error;
      rows.push(...((data ?? []) as NewsImageRow[]));
    }
    if (urls.length > 0) {
      const { data, error } = await db.from('news_items').select('id, url, title, image_url, source_name').in('url', urls);
      if (error) throw error;
      rows.push(...((data ?? []) as NewsImageRow[]));
    }
    const options = buildFeatureImageOptions({ ...args, rows });
    const { error } = await db
      .from('newsletter_runs')
      .update({ feature_image_options: options })
      .eq('workflow_run_id', runId);
    if (error) throw error;
    return options;
  } catch (err) {
    log.warn({ err, runId }, 'could not list feature images (review goes on without them)');
    return null;
  }
}
