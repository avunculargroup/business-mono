import { describe, it, expect, vi, beforeEach } from 'vitest';
import sharp from 'sharp';
import { createFakeSupabase, type FakeSupabaseClient } from '../../../test/mocks/supabase.js';

const fakeSupabase: FakeSupabaseClient = createFakeSupabase();
const download = vi.fn();
const upload = vi.fn();
const storageFrom = vi.fn((_bucket: string) => ({ download, upload }));
Object.assign(fakeSupabase, { storage: { from: storageFrom } });

vi.mock('@platform/db', () => ({
  get supabase() {
    return fakeSupabase;
  },
}));

const { addReportCovers, coverPathFor, renderCover, COVER_WIDTH, COVER_BUCKET } = await import('./cover.js');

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
  storageFrom.mockClear();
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

  it('names a cover by its Minute row', () => {
    expect(coverPathFor('abc')).toBe('abc.webp');
  });
});
