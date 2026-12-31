/**
 * Covers for Minute's reports.
 *
 * Minute draws a cover from the title and publisher for every report. This
 * step adds a picture where it can, as a small WebP in the private
 * `report-covers` bucket recorded on the Minute row:
 *   - page: for a PDF, page one of BTS's stored copy. The PDF itself never
 *     leaves the private `reports` bucket.
 *   - share: for a web page, the image the page names for link previews
 *     (og:image), read from BTS's stored copy of the page and fetched from the
 *     publisher. A site-wide default (the same image on two reports) or a logo
 *     shape is left out, so the drawn cover stays.
 * Minute signs a short-lived link with the subscriber's own session, and the
 * bucket's policy serves a cover only while its report is published.
 *
 * A report with no usable picture is not an error a subscriber sees: the row
 * keeps its drawn cover, and `cover_checked_at` stops the step trying it every run.
 */

import sharp from 'sharp';
import { getDocumentProxy, renderPageAsImage } from 'unpdf';
import { supabase } from '@platform/db';
import { createLogger } from '../../lib/logger.js';
import { findOgImage } from '../../lib/fetchOgImage.js';
import { fetchBytes } from '../../lib/reportWatch/http.js';
// For its Math.sumPrecise shim, which pdf.js needs on Node 22.
import '../../lib/reportWatch/extract/pdfText.js';

const log = createLogger('report-cover');

/** Where report watch keeps the originals (private). */
const REPORTS_BUCKET = 'reports';

/** Where the covers go (private; see 20261230150000_client_report_covers). */
export const COVER_BUCKET = 'report-covers';

/** Covers per report watch run. Each is one download and one render. */
export const MAX_COVERS_PER_RUN = 10;

/**
 * Stored width in pixels. The largest cover Minute shows is 200px wide, so this
 * is sharp on a 2x screen with room to spare, and a page is ~30 to 60 KB.
 */
export const COVER_WIDTH = 480;

/** The bucket's own limit. A cover bigger than this is a page that is mostly photograph. */
const MAX_COVER_BYTES = 1024 * 1024;

/**
 * Larger PDFs keep the drawn cover. pdf.js holds the whole file in memory,
 * and a 23 MB report (River Business Report 2025) took the agents server from
 * ~350 MB to ~730 MB and restarted it on 30 Dec. The server shares 1 GB with
 * every listener, so a cover is never worth that.
 */
export const MAX_PDF_BYTES = 10 * 1024 * 1024;

/**
 * pdf.js skips any image on the page larger than this many pixels (about
 * 16 MB decoded), so one full-bleed photograph cannot balloon the render. A
 * skipped image leaves a gap on the cover, which reads better than a restart.
 */
export const MAX_IMAGE_PIXELS = 4_000_000;

/** A share image larger than this is not fetched. */
const MAX_SHARE_BYTES = 5 * 1024 * 1024;

/**
 * Link-preview images are about 1.91:1. Narrower than this is a logo or a
 * square avatar, and smaller than this reads as a blur at 200px.
 */
const MIN_SHARE_WIDTH = 400;
const MIN_SHARE_HEIGHT = 200;
const MIN_SHARE_RATIO = 1.3;

/** An address that names itself as a logo or a stock default is a site-wide image. */
const GENERIC_IMAGE = /logo|default|placeholder|fallback|favicon|sprite|brand/i;

/**
 * Page one of a PDF as a WebP, or null when it will not render. Rendered at
 * twice the stored width and scaled down, which reads better at small sizes
 * than rendering straight to the target width.
 */
export async function renderCover(pdf: Uint8Array): Promise<Uint8Array | null> {
  try {
    if (pdf.byteLength > MAX_PDF_BYTES) return null;
    // A copy: pdf.js detaches the buffer it is handed.
    const doc = await getDocumentProxy(new Uint8Array(pdf), { maxImageSize: MAX_IMAGE_PIXELS });
    let png: ArrayBuffer;
    try {
      png = await renderPageAsImage(doc, 1, {
        canvasImport: () => import('@napi-rs/canvas'),
        width: COVER_WIDTH * 2,
      });
    } finally {
      // Passed a document, unpdf leaves it open; free its memory before the next one.
      await doc.loadingTask.destroy();
    }
    const webp = await sharp(Buffer.from(png))
      .flatten({ background: '#ffffff' })
      .resize({ width: COVER_WIDTH, withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer();
    return webp.length <= MAX_COVER_BYTES ? new Uint8Array(webp) : null;
  } catch (err) {
    log.warn({ err }, 'page one did not render');
    return null;
  }
}

/**
 * Where a share image may be fetched from: https only, a named host (no IP
 * address, no local or internal name) and no credentials. The address comes
 * from a page's own HTML, so this is the line between "the publisher's CDN"
 * and anything else.
 */
export function shareImageAllowed(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  if (!host.includes('.') || host.endsWith('.local') || host.endsWith('.internal') || host === 'localhost') return false;
  if (/^[\d.]+$/.test(host) || host.includes(':') || host.startsWith('[')) return false;
  return !GENERIC_IMAGE.test(url.pathname);
}

/**
 * A fetched share image as a WebP, or null when it is not one Minute should
 * use: not an image, too small, or the square-ish shape of a logo.
 */
export async function shareCover(image: Uint8Array): Promise<Uint8Array | null> {
  try {
    const meta = await sharp(Buffer.from(image)).metadata();
    const width = meta.width ?? 0;
    const height = meta.height ?? 0;
    if (width < MIN_SHARE_WIDTH || height < MIN_SHARE_HEIGHT || width / height < MIN_SHARE_RATIO) return null;
    const webp = await sharp(Buffer.from(image))
      .flatten({ background: '#ffffff' })
      .resize({ width: COVER_WIDTH, withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer();
    return webp.length <= MAX_COVER_BYTES ? new Uint8Array(webp) : null;
  } catch {
    return null;
  }
}

/** The object name for a row's cover. The migration's CHECK holds it to this shape. */
export function coverPathFor(clientReportId: string): string {
  return `${clientReportId}.webp`;
}

interface CoverCandidate {
  id: string;
  report_id: string;
}

interface StoredReport {
  id: string;
  storage_path: string | null;
  file_format: string;
  source_url: string;
  canonical_url: string | null;
}

interface Found {
  bytes: Uint8Array;
  kind: 'page' | 'share';
  sourceUrl: string | null;
}

/**
 * Find covers for rows that have none and have not been tried. Returns how
 * many covers were added. Never throws: a cover is a nicety, and report
 * watch's own work must not fail for one.
 */
export async function addReportCovers(limit = MAX_COVERS_PER_RUN): Promise<number> {
  try {
    const { data: rows, error } = await supabase
      .from('client_reports')
      .select('id, report_id')
      .is('cover_path', null)
      .is('cover_checked_at', null)
      .not('report_id', 'is', null)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) {
      log.error({ error: error.message }, 'failed to read rows for covers');
      return 0;
    }
    const candidates = (rows ?? []) as CoverCandidate[];
    if (candidates.length === 0) return 0;

    const { data: reports, error: reportsError } = await supabase
      .from('reports')
      .select('id, storage_path, file_format, source_url, canonical_url')
      .in(
        'id',
        candidates.map((row) => row.report_id),
      );
    if (reportsError) {
      log.error({ error: reportsError.message }, 'failed to read stored reports for covers');
      return 0;
    }
    const stored = new Map(((reports ?? []) as StoredReport[]).map((report) => [report.id, report]));

    let added = 0;
    // One at a time: each PDF is held in memory while its page renders.
    for (const row of candidates) {
      const report = stored.get(row.report_id);
      const found = report ? await findCover(report) : null;
      if (!found) {
        await markChecked(row.id);
        continue;
      }
      if (found.sourceUrl && (await isSiteDefault(row.id, found.sourceUrl))) {
        // Kept, so a later report with the same image is spotted too.
        await markChecked(row.id, found.sourceUrl);
        continue;
      }
      // A failed upload is left unmarked, so the next run tries it again.
      if (await saveCover(row.id, found)) added += 1;
    }
    return added;
  } catch (err) {
    log.error({ err }, 'cover step failed');
    return 0;
  }
}

async function findCover(report: StoredReport): Promise<Found | null> {
  if (!report.storage_path) return null;
  const { data, error } = await supabase.storage.from(REPORTS_BUCKET).download(report.storage_path);
  if (error || !data) {
    log.warn({ storagePath: report.storage_path, error: error?.message }, 'stored report could not be read');
    return null;
  }
  if (report.file_format === 'pdf') {
    // Checked before reading the body, so a large file is never held twice.
    if (data.size > MAX_PDF_BYTES) return null;
    const page = await renderCover(new Uint8Array(await data.arrayBuffer()));
    return page ? { bytes: page, kind: 'page', sourceUrl: null } : null;
  }

  const html = new TextDecoder().decode(await data.arrayBuffer());
  const imageUrl = findOgImage(html, report.canonical_url ?? report.source_url);
  if (!imageUrl || !shareImageAllowed(imageUrl)) return null;
  const fetched = await fetchBytes(imageUrl, MAX_SHARE_BYTES, { Accept: 'image/*' });
  if (!fetched.ok || !/^image\//i.test(fetched.artefact.contentType ?? '')) return null;
  const share = await shareCover(fetched.artefact.bytes);
  return share ? { bytes: share, kind: 'share', sourceUrl: imageUrl } : null;
}

/**
 * A share image already on another report is the publisher's site-wide
 * default, not this report's. It is used for neither: the other rows lose
 * theirs too, so the first report from a publisher does not keep a logo.
 */
async function isSiteDefault(clientReportId: string, sourceUrl: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('client_reports')
    .select('id, cover_path')
    .eq('cover_source_url', sourceUrl)
    .neq('id', clientReportId);
  if (error) {
    log.warn({ error: error.message }, 'share image reuse could not be checked');
    return true;
  }
  const others = (data ?? []) as { id: string; cover_path: string | null }[];
  if (others.length === 0) return false;

  const withCover = others.filter((other) => other.cover_path);
  if (withCover.length > 0) {
    const { error: clearError } = await supabase
      .from('client_reports')
      .update({ cover_path: null, cover_kind: null })
      .in(
        'id',
        withCover.map((other) => other.id),
      );
    if (clearError) log.warn({ error: clearError.message }, 'site-wide share image not cleared');
    else await supabase.storage.from(COVER_BUCKET).remove(withCover.map((other) => other.cover_path!));
  }
  return true;
}

async function saveCover(clientReportId: string, found: Found): Promise<boolean> {
  const path = coverPathFor(clientReportId);
  const { error: uploadError } = await supabase.storage
    .from(COVER_BUCKET)
    .upload(path, found.bytes, { contentType: 'image/webp', upsert: true });
  if (uploadError) {
    log.warn({ clientReportId, error: uploadError.message }, 'cover upload failed');
    return false;
  }
  const { error } = await supabase
    .from('client_reports')
    .update({
      cover_path: path,
      cover_kind: found.kind,
      cover_source_url: found.sourceUrl,
      cover_checked_at: new Date().toISOString(),
    })
    .eq('id', clientReportId);
  if (error) {
    log.error({ clientReportId, error: error.message }, 'cover saved but not recorded');
    return false;
  }
  return true;
}

async function markChecked(clientReportId: string, sourceUrl?: string): Promise<void> {
  const { error } = await supabase
    .from('client_reports')
    .update({
      cover_checked_at: new Date().toISOString(),
      ...(sourceUrl ? { cover_source_url: sourceUrl } : {}),
    })
    .eq('id', clientReportId);
  if (error) log.warn({ clientReportId, error: error.message }, 'cover check not recorded');
}
