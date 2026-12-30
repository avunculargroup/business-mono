/**
 * Page-one covers for PDF reports in Minute.
 *
 * Minute draws a cover from the title and publisher for every report. For a
 * PDF, this step renders page one of BTS's stored copy into a small WebP in
 * the private `report-covers` bucket and records it on the Minute row. Minute
 * signs a short-lived link to it with the subscriber's own session, and the
 * bucket's policy serves it only while the report is published. The PDF itself
 * never leaves the private `reports` bucket.
 *
 * A PDF that will not render is not an error a subscriber sees: the row keeps
 * its drawn cover, and `cover_checked_at` stops the step trying it every run.
 */

import sharp from 'sharp';
import { renderPageAsImage } from 'unpdf';
import { supabase } from '@platform/db';
import { createLogger } from '../../lib/logger.js';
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

/** Larger PDFs are left with a drawn cover: pdf.js holds the whole file in memory. */
const MAX_PDF_BYTES = 30 * 1024 * 1024;

/**
 * Page one of a PDF as a WebP, or null when it will not render. Rendered at
 * twice the stored width and scaled down, which reads better at small sizes
 * than rendering straight to the target width.
 */
export async function renderCover(pdf: Uint8Array): Promise<Uint8Array | null> {
  try {
    // A copy: pdf.js detaches the buffer it is handed.
    const png = await renderPageAsImage(new Uint8Array(pdf), 1, {
      canvasImport: () => import('@napi-rs/canvas'),
      width: COVER_WIDTH * 2,
    });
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
}

/**
 * Render covers for PDF rows that have none and have not been tried. Returns
 * how many covers were added. Never throws: a cover is a nicety, and report
 * watch's own work must not fail for one.
 */
export async function addReportCovers(limit = MAX_COVERS_PER_RUN): Promise<number> {
  try {
    const { data: rows, error } = await supabase
      .from('client_reports')
      .select('id, report_id')
      .eq('file_format', 'pdf')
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
      .select('id, storage_path, file_format')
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
      const path = report?.file_format === 'pdf' ? report.storage_path : null;
      const cover = path ? await coverFrom(path) : null;
      if (!cover) {
        await markChecked(row.id);
        continue;
      }
      // A failed upload is left unmarked, so the next run tries it again.
      if (await saveCover(row.id, cover)) added += 1;
    }
    return added;
  } catch (err) {
    log.error({ err }, 'cover step failed');
    return 0;
  }
}

async function coverFrom(storagePath: string): Promise<Uint8Array | null> {
  const { data, error } = await supabase.storage.from(REPORTS_BUCKET).download(storagePath);
  if (error || !data) {
    log.warn({ storagePath, error: error?.message }, 'stored report could not be read');
    return null;
  }
  if (data.size > MAX_PDF_BYTES) return null;
  return renderCover(new Uint8Array(await data.arrayBuffer()));
}

async function saveCover(clientReportId: string, cover: Uint8Array): Promise<boolean> {
  const path = coverPathFor(clientReportId);
  const { error: uploadError } = await supabase.storage
    .from(COVER_BUCKET)
    .upload(path, cover, { contentType: 'image/webp', upsert: true });
  if (uploadError) {
    log.warn({ clientReportId, error: uploadError.message }, 'cover upload failed');
    return false;
  }
  const { error } = await supabase
    .from('client_reports')
    .update({ cover_path: path, cover_checked_at: new Date().toISOString() })
    .eq('id', clientReportId);
  if (error) {
    log.error({ clientReportId, error: error.message }, 'cover saved but not recorded');
    return false;
  }
  return true;
}

async function markChecked(clientReportId: string): Promise<void> {
  const { error } = await supabase
    .from('client_reports')
    .update({ cover_checked_at: new Date().toISOString() })
    .eq('id', clientReportId);
  if (error) log.warn({ clientReportId, error: error.message }, 'cover check not recorded');
}
