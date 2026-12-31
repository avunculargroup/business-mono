import { describe, it, expect, vi, beforeEach } from 'vitest';
import sharp from 'sharp';
import { createFakeSupabase, type FakeSupabaseClient } from '../../../test/mocks/supabase.js';

const fakeSupabase: FakeSupabaseClient = createFakeSupabase();
const download = vi.fn();
const upload = vi.fn();
const remove = vi.fn(async () => ({ error: null }));
const storageFrom = vi.fn((_bucket: string) => ({ download, upload, remove }));
const fetchBytes = vi.fn();
Object.assign(fakeSupabase, { storage: { from: storageFrom } });

vi.mock('@platform/db', () => ({
  get supabase() {
    return fakeSupabase;
  },
}));

vi.mock('../../lib/reportWatch/http.js', () => ({
  fetchBytes: (...args: unknown[]) => fetchBytes(...args),
}));

const {
  addReportCovers,
  coverPathFor,
  renderCover,
  shareCover,
  shareImageAllowed,
  COVER_WIDTH,
  COVER_BUCKET,
  MAX_PDF_BYTES,
} =
  await import('./cover.js');

/** A plain grey image of the given size, as PNG bytes. */
async function image(width: number, height: number): Promise<Uint8Array> {
  const png = await sharp({ create: { width, height, channels: 3, background: '#777777' } }).png().toBuffer();
  return new Uint8Array(png);
}

const pageHtml = (src: string) =>
  new TextEncoder().encode(`<html><head><meta property="og:image" content="${src}"></head><body>x</body></html>`);

/**
 * A one-page A4 PDF with a black band across the top half, built by hand so
 * the test needs no fixture file. Offsets in the xref are computed, so pdf.js
 * reads it without falling back to repair.
 */
function onePagePdf(): Uint8Array {
  const content = '0 0 0 rg 0 421 595 421 re f';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(body.length);
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(body);
}

/**
 * A one-page PDF whose page draws a grey image of the given pixel size, as an
 * uncompressed 8-bit greyscale XObject. 3000 x 3000 is 9 million pixels, over
 * twice the renderer's cap, so pdf.js must skip it, and 9 MB stays under the file cap.
 */
function pagedWithImage(width: number, height: number): Uint8Array {
  const pixels = '\x80'.repeat(width * height);
  const content = `q 595 0 0 842 0 0 cm /Im0 Do Q`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Length ${pixels.length} >>\nstream\n${pixels}\nendstream`,
  ];
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(body.length);
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  // latin1, one byte per character, so the 0x80 pixels and the offsets stay exact.
  return Uint8Array.from(body, (ch) => ch.charCodeAt(0));
}

const blob = (bytes: Uint8Array) => ({
  size: bytes.byteLength,
  arrayBuffer: async () => bytes.slice().buffer,
});

function updates(): Record<string, unknown>[] {
  return fakeSupabase
    .__buildersFor('client_reports')
    .flatMap((b) => b.update.mock.calls.map((c) => c[0] as Record<string, unknown>));
}

beforeEach(() => {
  fakeSupabase.from.mockClear();
  fakeSupabase.__builders.length = 0;
  fakeSupabase.__responses.clear();
  download.mockReset();
  upload.mockReset();
  remove.mockClear();
  storageFrom.mockClear();
  fetchBytes.mockReset();
  upload.mockResolvedValue({ error: null });
});

describe('renderCover', () => {
  it('renders page one as a WebP at the stored width, in the page\'s proportions', async () => {
    const cover = await renderCover(onePagePdf());

    expect(cover).not.toBeNull();
    const meta = await sharp(Buffer.from(cover!)).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(COVER_WIDTH);
    expect(meta.height).toBe(Math.round((COVER_WIDTH * 842) / 595));

    // The band is at the top of the page, so the top is dark and the bottom white.
    const { data, info } = await sharp(Buffer.from(cover!)).greyscale().raw().toBuffer({ resolveWithObject: true });
    const at = (y: number) => data[y * info.width + Math.floor(info.width / 2)]!;
    expect(at(10)).toBeLessThan(40);
    expect(at(info.height - 10)).toBeGreaterThan(215);
  }, 20_000);

  it('leaves a PDF over the size cap to the drawn cover, without opening it', async () => {
    const big = new Uint8Array(MAX_PDF_BYTES + 1);
    big.set(onePagePdf());

    await expect(renderCover(big)).resolves.toBeNull();
  });

  it('still renders a page whose image is too large to decode, leaving the image out', async () => {
    const cover = await renderCover(pagedWithImage(3000, 3000));

    expect(cover).not.toBeNull();
    expect((await sharp(Buffer.from(cover!)).metadata()).width).toBe(COVER_WIDTH);
  }, 20_000);

  it('returns null for a file that is not a PDF', async () => {
    await expect(renderCover(new TextEncoder().encode('<html></html>'))).resolves.toBeNull();
  });
});

describe('addReportCovers', () => {
  function seed(rows: unknown[], reports: unknown[]) {
    fakeSupabase.__setResponses('client_reports', [
      { data: rows, error: null },
      { data: null, error: null },
      { data: null, error: null },
    ]);
    fakeSupabase.__setResponse('reports', { data: reports, error: null });
  }

  it('renders, uploads and records a cover for a PDF row with none', async () => {
    seed([{ id: '0b6f1d2e-4c1a-4f6e-9d3b-2a7c5e8f9a10', report_id: 'r1' }], [
      { id: 'r1', storage_path: 'rba/abc.pdf', file_format: 'pdf' },
    ]);
    download.mockResolvedValue({ data: blob(onePagePdf()), error: null });

    await expect(addReportCovers()).resolves.toBe(1);

    expect(storageFrom).toHaveBeenCalledWith('reports');
    expect(download).toHaveBeenCalledWith('rba/abc.pdf');
    expect(storageFrom).toHaveBeenCalledWith(COVER_BUCKET);
    const [path, , options] = upload.mock.calls[0]!;
    expect(path).toBe('0b6f1d2e-4c1a-4f6e-9d3b-2a7c5e8f9a10.webp');
    expect(options).toEqual({ contentType: 'image/webp', upsert: true });
    expect(updates()[0]).toMatchObject({ cover_path: '0b6f1d2e-4c1a-4f6e-9d3b-2a7c5e8f9a10.webp' });
    expect(updates()[0]!['cover_checked_at']).toEqual(expect.any(String));
  }, 20_000);

  it('marks a PDF that will not render as checked, with no cover', async () => {
    seed([{ id: 'c1', report_id: 'r1' }], [{ id: 'r1', storage_path: 'x/broken.pdf', file_format: 'pdf' }]);
    download.mockResolvedValue({ data: blob(new TextEncoder().encode('not a pdf')), error: null });

    await expect(addReportCovers()).resolves.toBe(0);

    expect(upload).not.toHaveBeenCalled();
    expect(updates()).toEqual([{ cover_checked_at: expect.any(String) }]);
  });

  it('leaves a row unmarked when the upload fails, so the next run tries again', async () => {
    seed([{ id: 'c1', report_id: 'r1' }], [{ id: 'r1', storage_path: 'rba/abc.pdf', file_format: 'pdf' }]);
    download.mockResolvedValue({ data: blob(onePagePdf()), error: null });
    upload.mockResolvedValue({ error: { message: 'storage down' } });

    await expect(addReportCovers()).resolves.toBe(0);

    expect(updates()).toEqual([]);
  }, 20_000);

  it('does nothing when no row needs a cover', async () => {
    seed([], []);

    await expect(addReportCovers()).resolves.toBe(0);

    expect(fakeSupabase.from).not.toHaveBeenCalledWith('reports');
    expect(storageFrom).not.toHaveBeenCalled();
  });

  it('uses a web page\'s share image, fetched from the publisher, as a share cover', async () => {
    seed([{ id: 'c1', report_id: 'r1' }], [
      { id: 'r1', storage_path: 'bis/page.html', file_format: 'html', source_url: 'https://www.bis.org/publ/q.htm', canonical_url: null },
    ]);
    fakeSupabase.__setResponses('client_reports', [
      { data: [{ id: 'c1', report_id: 'r1' }], error: null },
      { data: [], error: null },
      { data: null, error: null },
    ]);
    download.mockResolvedValue({ data: blob(pageHtml('/img/q2612-cover.jpg')), error: null });
    fetchBytes.mockResolvedValue({ ok: true, artefact: { bytes: await image(1200, 630), contentType: 'image/png' } });

    await expect(addReportCovers()).resolves.toBe(1);

    expect(fetchBytes).toHaveBeenCalledWith('https://www.bis.org/img/q2612-cover.jpg', expect.any(Number), {
      Accept: 'image/*',
    });
    expect(updates().at(-1)).toMatchObject({
      cover_path: 'c1.webp',
      cover_kind: 'share',
      cover_source_url: 'https://www.bis.org/img/q2612-cover.jpg',
    });
  });

  it('treats a share image already on another report as the site\'s default, and uses it for neither', async () => {
    seed([], []);
    fakeSupabase.__setResponses('client_reports', [
      { data: [{ id: 'c2', report_id: 'r2' }], error: null },
      { data: [{ id: 'c1', cover_path: 'c1.webp' }], error: null },
      { data: null, error: null },
      { data: null, error: null },
    ]);
    fakeSupabase.__setResponse('reports', {
      data: [{ id: 'r2', storage_path: 'bis/two.html', file_format: 'html', source_url: 'https://www.bis.org/b.htm', canonical_url: null }],
      error: null,
    });
    download.mockResolvedValue({ data: blob(pageHtml('https://www.bis.org/img/share.jpg')), error: null });
    fetchBytes.mockResolvedValue({ ok: true, artefact: { bytes: await image(1200, 630), contentType: 'image/jpeg' } });

    await expect(addReportCovers()).resolves.toBe(0);

    expect(upload).not.toHaveBeenCalled();
    expect(updates()).toEqual([
      { cover_path: null, cover_kind: null },
      { cover_checked_at: expect.any(String), cover_source_url: 'https://www.bis.org/img/share.jpg' },
    ]);
    expect(remove).toHaveBeenCalledWith(['c1.webp']);
  });

  it('names a cover by its Minute row', () => {
    expect(coverPathFor('abc')).toBe('abc.webp');
  });
});

describe('share images', () => {
  it('are fetched only over https from a named host, and never a logo', () => {
    expect(shareImageAllowed('https://www.bis.org/img/q.jpg')).toBe(true);
    expect(shareImageAllowed('http://www.bis.org/img/q.jpg')).toBe(false);
    expect(shareImageAllowed('https://10.0.0.1/img/q.jpg')).toBe(false);
    expect(shareImageAllowed('https://localhost/q.jpg')).toBe(false);
    expect(shareImageAllowed('https://api.railway.internal/q.jpg')).toBe(false);
    expect(shareImageAllowed('https://user:pw@www.bis.org/q.jpg')).toBe(false);
    expect(shareImageAllowed('https://www.bis.org:8443/q.jpg')).toBe(false);
    expect(shareImageAllowed('https://www.bis.org/img/bis-logo.png')).toBe(false);
    expect(shareImageAllowed('not a url')).toBe(false);
  });

  it('keep a link-preview shape and drop a square or small image', async () => {
    const cover = await shareCover(await image(1200, 630));
    expect(cover).not.toBeNull();
    expect((await sharp(Buffer.from(cover!)).metadata()).width).toBe(COVER_WIDTH);

    await expect(shareCover(await image(600, 600))).resolves.toBeNull();
    await expect(shareCover(await image(300, 160))).resolves.toBeNull();
    await expect(shareCover(new TextEncoder().encode('not an image'))).resolves.toBeNull();
  });
});
