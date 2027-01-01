/**
 * PDF text layer, via unpdf.
 *
 * The cheap, deterministic, offline first rung of the extraction waterfall. Most
 * institutional PDFs are typeset digitally and have a perfectly good text layer;
 * paying an OCR vendor to re-read them would be spending money to get a worse
 * answer.
 *
 * Pages are extracted SEPARATELY and kept separate all the way through. Page
 * boundaries are not a formatting detail here — they are the citation anchor
 * (`report_segments.page_number`), and a chunk that spans two pages cannot be
 * cited cleanly.
 */

import { getDocumentProxy } from 'unpdf';
import { createLogger } from '../../logger.js';

const log = createLogger('report-watch-pdf');

// pdf.js 5 (bundled by unpdf) calls Math.sumPrecise, which Node 22 lacks. Each
// embedded CFF/Type1 font then logs "TypeError: Math.sumPrecise is not a
// function" while pdf.js rebuilds it. The call sites sum byte lengths and glyph
// or column widths, where a plain sum's rounding is immaterial.
if (typeof (Math as { sumPrecise?: unknown }).sumPrecise !== 'function') {
  (Math as unknown as { sumPrecise: (xs: Iterable<number>) => number }).sumPrecise = (xs) => {
    let sum = 0;
    for (const x of xs) sum += x;
    return sum;
  };
}

export interface PdfExtraction {
  ok: true;
  /** One entry per page, in order. Empty strings preserved — a blank page is a fact. */
  pages: string[];
  pageCount: number;
  /** From the PDF's document info dictionary, when present. */
  title: string | null;
  /** ISO date from CreationDate/ModDate, when parseable. */
  createdAt: string | null;
}

export type PdfExtractionResult = PdfExtraction | { ok: false; message: string };

/**
 * PDF dates are `D:YYYYMMDDHHmmSS±HH'mm'`. unpdf may hand back a Date when
 * `parseDates` is on, but the raw string is the common case and the format is
 * rigid enough to slice.
 */
export function parsePdfDate(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value !== 'string') return null;
  const m = /^D:(\d{4})(\d{2})(\d{2})/.exec(value.trim());
  if (!m) {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : new Date(parsed).toISOString().slice(0, 10);
  }
  const [, y, mo, d] = m;
  // A structurally valid but nonsensical date (month 00) is worse than none:
  // it would win the published_at waterfall over a correct scraped date.
  const iso = `${y}-${mo}-${d}`;
  return Number.isNaN(Date.parse(iso)) ? null : iso;
}

function cleanTitle(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const title = value.trim();
  if (!title) return null;
  // Producers routinely leave the source filename or a template name in the
  // Title field. Neither is a report title, and both read badly in the feed.
  if (/^(untitled|microsoft word|document\d*|slide\d*)/i.test(title)) return null;
  if (/\.(docx?|pptx?|indd|pdf)$/i.test(title)) return null;
  return title;
}

/**
 * The text of one page, as unpdf's `extractText` builds it.
 *
 * The document is read one page at a time, and each page's parsed fonts and
 * operator lists are released before the next is opened. unpdf's `extractText`
 * reads every page at once, and `getMeta` parses the whole file a second time:
 * and Node keeps the memory it peaked at long after the run ends. Report watch's
 * 7am run on 1 Jan 2027 left the agents server at about 500 MB, up from 360 MB,
 * on a server with 1 GB shared by every listener. Reading page by page cut the
 * lasting footprint by about a third in a local run over a 300-page PDF.
 */
async function pageText(page: {
  getTextContent: () => Promise<{ items: unknown[] }>;
}): Promise<string> {
  const content = await page.getTextContent();
  return (content.items as Array<{ str?: string | null; hasEOL?: boolean }>)
    .filter((item) => item.str != null)
    .map((item) => item.str + (item.hasEOL ? '\n' : ''))
    .join('');
}

export async function extractPdfText(bytes: Uint8Array): Promise<PdfExtractionResult> {
  try {
    // A fresh copy: pdf.js transfers/detaches the buffer it is handed, and the
    // caller still needs these bytes for the content hash and OCR upload.
    const doc = await getDocumentProxy(new Uint8Array(bytes));
    try {
      const pages: string[] = [];
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n);
        try {
          pages.push((await pageText(page)).trim());
        } finally {
          page.cleanup();
        }
      }

      let title: string | null = null;
      let createdAt: string | null = null;
      try {
        const info = (await doc.getMetadata()).info as Record<string, unknown> | undefined;
        title = cleanTitle(info?.['Title']);
        createdAt = parsePdfDate(info?.['CreationDate']) ?? parsePdfDate(info?.['ModDate']);
      } catch (err) {
        // Missing/corrupt metadata is not an extraction failure — the text is the
        // thing, and the title falls through to the next source.
        log.warn({ err }, 'pdf metadata unreadable');
      }

      return { ok: true, pages, pageCount: doc.numPages, title, createdAt };
    } finally {
      // A document we opened ourselves stays open until destroyed.
      await doc.loadingTask.destroy();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    log.warn({ err }, 'pdf text layer extraction failed');
    return { ok: false, message };
  }
}
