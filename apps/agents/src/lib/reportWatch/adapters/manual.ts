// Manual discovery — a fixed list of report URLs kept in
// `detection_config.manual.urls`.
//
// For backfilling: a publisher's earlier reports often drop off its pages, so
// no feed, sitemap or index page will find them again. Listing them here sends
// them through the same acquisition, extraction and feed handoff as any other
// candidate. Already-acquired URLs are left out of the queue by discovery, so
// the list can stay on the source without re-fetching anything.

import type {
  ReportAdapterInput,
  ReportAdapterResult,
  ReportDiscoveryAdapter,
  DiscoveredCandidate,
} from '../types.js';
import { configError, parseDateHint } from '../types.js';

export const manualAdapter: ReportDiscoveryAdapter = {
  strategy: 'manual',

  async discover({ config }: ReportAdapterInput): Promise<ReportAdapterResult> {
    const urls = config.manual?.urls;
    if (!Array.isArray(urls) || urls.length === 0) {
      return configError('manual detection needs `detection_config.manual.urls`');
    }

    const candidates: DiscoveredCandidate[] = [];
    for (const entry of urls) {
      const url = entry?.url?.trim();
      if (!url) continue;
      candidates.push({
        rawUrl: url,
        titleHint: entry.title?.trim() || null,
        publishedAtHint: entry.published_at ? parseDateHint(entry.published_at) : null,
        landingUrl: null,
      });
    }
    return { ok: true, candidates };
  },
};
