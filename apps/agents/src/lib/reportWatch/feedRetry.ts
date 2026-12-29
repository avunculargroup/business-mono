/**
 * Feed retry — hand recent reports that never reached the feed to it again.
 *
 * A report can be stored and indexed but miss the feed: the metadata or rubric
 * call failed (model credit ran out), or an earlier version of the feed handoff
 * dropped it as a duplicate of a newsletter that cited it. Without a second try
 * those reports stay out of HQ's feed for good, because acquisition never
 * revisits a candidate it has already acquired.
 *
 * Bounded on both sides so a persistent failure can't grow without limit: only
 * reports from the last RETRY_WINDOW_DAYS, at most RETRY_LIMIT per run.
 */

import type { ReportExtractionQuality } from '@platform/shared';
import { reportDb } from './db.js';
import { createLogger } from '../logger.js';
import { reportToNewsItem } from './toNewsItem.js';

const log = createLogger('report-watch-feed-retry');

export const RETRY_WINDOW_DAYS = 14;
export const RETRY_LIMIT = 10;

interface UnfedReport {
  id: string;
  source_id: string;
  title: string;
  body: string | null;
  source_url: string;
  canonical_url: string | null;
  published_at: string | null;
  file_format: 'pdf' | 'html';
  page_count: number | null;
  word_count: number | null;
  extraction_quality: ReportExtractionQuality;
}

/** Returns the number of news items created. Never throws. */
export async function retryFeedHandoff(routineId: string | null, now: Date = new Date()): Promise<number> {
  try {
    const since = new Date(now.getTime() - RETRY_WINDOW_DAYS * 86_400_000).toISOString();
    const { data: reports, error } = await reportDb
      .from('reports')
      .select<UnfedReport>(
        'id, source_id, title, body, source_url, canonical_url, published_at, file_format, page_count, word_count, extraction_quality',
      )
      .is('news_item_id', null)
      .is('superseded_at', null)
      .gte('created_at', since)
      .order('created_at', { ascending: true })
      .limit(RETRY_LIMIT);
    if (error) {
      log.error({ err: error }, 'unfed report lookup failed');
      return 0;
    }
    if (!reports || reports.length === 0) return 0;

    const sourceIds = [...new Set(reports.map((r) => r.source_id))];
    const { data: sources } = await reportDb
      .from('news_sources')
      .select<{ id: string; name: string; tier: string | null }>('id, name, tier')
      .in('id', sourceIds);
    const sourceById = new Map((sources ?? []).map((s) => [s.id, s]));

    let created = 0;
    for (const report of reports) {
      const source = sourceById.get(report.source_id);
      if (!source || !report.body) continue;

      // The same page already in the feed by URL: link to it rather than paying
      // for a metadata call that ingestion would then refuse.
      const { data: sameUrl } = await reportDb
        .from('news_items')
        .select<{ id: string }>('id')
        .eq('url', report.source_url)
        .limit(1);
      if (sameUrl && sameUrl.length > 0) {
        await reportDb.from('reports').update({ news_item_id: sameUrl[0]!.id }).eq('id', report.id);
        continue;
      }

      const feed = await reportToNewsItem({
        reportId: report.id,
        sourceId: report.source_id,
        sourceName: source.name,
        sourceTier: source.tier,
        title: report.title,
        body: report.body,
        url: report.source_url,
        canonicalUrl: report.canonical_url,
        publishedAt: report.published_at,
        fileFormat: report.file_format,
        pageCount: report.page_count,
        wordCount: report.word_count ?? 0,
        extractionQuality: report.extraction_quality,
        routineId,
      });
      if (feed.newsItemId) created += 1;
    }

    log.info({ retried: reports.length, created }, 'feed retry complete');
    return created;
  } catch (err) {
    log.error({ err }, 'feed retry failed');
    return 0;
  }
}
