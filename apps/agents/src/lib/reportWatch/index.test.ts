import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFakeSupabase, type FakeSupabaseClient } from '../../../test/mocks/supabase.js';

let fakeSupabase: FakeSupabaseClient;
vi.mock('@platform/db', () => ({
  get supabase() {
    return fakeSupabase;
  },
}));

const discoverMock = vi.fn();
const recordHealthMock = vi.fn(async () => undefined);
vi.mock('./discover.js', () => ({
  discoverForSource: (...args: unknown[]) => discoverMock(...args),
  recordDiscoveryHealth: (...args: unknown[]) => recordHealthMock(...(args as [])),
}));

const acquireMock = vi.fn();
vi.mock('./acquire.js', () => ({
  acquireCandidate: (...args: unknown[]) => acquireMock(...args),
}));

const extractMock = vi.fn();
vi.mock('./extract/index.js', () => ({
  extractReport: (...args: unknown[]) => extractMock(...args),
}));

const persistMock = vi.fn();
vi.mock('./persistReport.js', () => ({
  persistReport: (...args: unknown[]) => persistMock(...args),
}));

const feedMock = vi.fn();
vi.mock('./toNewsItem.js', () => ({
  reportToNewsItem: (...args: unknown[]) => feedMock(...args),
}));

const markAcquiredMock = vi.fn(async () => undefined);
const markDuplicateMock = vi.fn(async () => undefined);
const markSkippedMock = vi.fn(async () => undefined);
const markAttemptFailedMock = vi.fn(async () => 'new' as const);
const markBlockedMock = vi.fn(async () => undefined);
const markRegisteredMock = vi.fn(async () => undefined);
vi.mock('./candidateStatus.js', () => ({
  markRegistered: (...a: unknown[]) => markRegisteredMock(...(a as [])),
  markAcquired: (...a: unknown[]) => markAcquiredMock(...(a as [])),
  markDuplicate: (...a: unknown[]) => markDuplicateMock(...(a as [])),
  markSkipped: (...a: unknown[]) => markSkippedMock(...(a as [])),
  markAttemptFailed: (...a: unknown[]) => markAttemptFailedMock(...(a as [])),
  markBlocked: (...a: unknown[]) => markBlockedMock(...(a as [])),
  recordHead: async () => undefined,
}));

const registerMock = vi.fn();
vi.mock('./registerFiling.js', () => ({
  registerFiling: (...args: unknown[]) => registerMock(...args),
}));

const draftReportsMock = vi.fn(async () => 0);
vi.mock('../../workflows/reportDraft/index.js', () => ({
  draftClientReports: () => draftReportsMock(),
}));

const addCoversMock = vi.fn(async () => 0);
vi.mock('../../workflows/reportDraft/cover.js', () => ({
  addReportCovers: () => addCoversMock(),
}));

const { runReportWatchScan } = await import('./index.js');

const NOW = new Date('2026-08-03T00:00:00Z');

const sourceRow = (over: Record<string, unknown> = {}) => ({
  id: 's1',
  name: 'River Financial',
  site_url: 'https://river.com',
  tier: 'tier_1',
  detection_strategies: ['index_page'],
  detection_config: {},
  crawl_delay_seconds: 0,
  ocr_enabled: false,
  ocr_page_limit: 40,
  max_candidates_per_run: 25,
  redistribution_default: 'internal_only',
  licence_notes: null,
  ...over,
});

const queued = (urlHash = 'h1') => ({
  url: 'https://river.com/files/a.pdf',
  urlHash,
  rawUrl: 'https://river.com/files/a.pdf',
  discoveryMethod: 'index_page',
  titleHint: 'A report',
  publishedAtHint: '2026-07-01',
  landingUrl: null,
  skipReason: null,
});

const discovery = (over: Record<string, unknown> = {}) => ({
  sourceId: 's1',
  sourceName: 'River Financial',
  strategyUsed: 'index_page',
  found: 1,
  newCandidates: 1,
  queued: [queued()],
  error: null,
  ...over,
});

const acquired = {
  outcome: 'acquired' as const,
  artefact: {
    url: 'https://river.com/files/a.pdf',
    canonicalUrl: null,
    bytes: new Uint8Array([1]),
    contentHash: 'hash-a',
    fileFormat: 'pdf' as const,
    fileName: 'a.pdf',
    fileSizeBytes: 1,
    storagePath: 'river-financial/2026/hash-a.pdf',
    lastModified: null,
  },
  head: { status: 200, contentType: 'application/pdf' },
};

const extraction = {
  pages: ['text'],
  body: 'text',
  pageCount: 1,
  wordCount: 1,
  method: 'pdf_text_layer' as const,
  quality: 'good' as const,
  metrics: { chars_per_page: 4, alpha_ratio: 1, empty_page_count: 0, ocr_pages: 0, page_count: 1 },
  ocrUsed: false,
  titleHint: null,
  publishedAtHint: null,
  error: null,
};

/** Candidate row lookups come back as 'new' unless a test says otherwise. */
function withCandidate(status = 'new', attempts = 0) {
  fakeSupabase.__setResponse('report_candidates', {
    data: { id: 'c1', attempts, status },
    error: null,
  });
}

beforeEach(() => {
  fakeSupabase = createFakeSupabase();
  for (const m of [discoverMock, acquireMock, extractMock, persistMock, feedMock,
    markAcquiredMock, markDuplicateMock, markSkippedMock, markAttemptFailedMock, recordHealthMock,
    markRegisteredMock, registerMock, markBlockedMock]) {
    m.mockClear();
  }
  fakeSupabase.__setResponse('news_sources', { data: [sourceRow()], error: null });
  withCandidate();
  discoverMock.mockResolvedValue(discovery());
  acquireMock.mockResolvedValue(acquired);
  extractMock.mockResolvedValue(extraction);
  persistMock.mockResolvedValue({
    reportId: 'r1', segments: 3, revisionOf: null, title: 'A report', publishedAt: '2026-07-01', error: null,
  });
  feedMock.mockResolvedValue({ newsItemId: 'n1', relevanceScore: 0.8, status: 'inserted' });
});

describe('runReportWatchScan', () => {
  it('runs discover → acquire → extract → persist → feed for a queued candidate', async () => {
    const result = await runReportWatchScan({}, 'rt1', NOW);

    expect(result).toMatchObject({
      sources_scanned: 1,
      candidates_found: 1,
      candidates_new: 1,
      reports_acquired: 1,
      segments_embedded: 3,
      news_items_created: 1,
      failed_sources: [],
      empty_sources: [],
    });
    expect(markAcquiredMock).toHaveBeenCalledWith('c1', 'r1');
    // The title and date the persist waterfalls resolved are handed to the feed
    // rather than re-derived, so the two rows agree.
    expect(feedMock.mock.calls[0][0]).toMatchObject({
      title: 'A report',
      publishedAt: '2026-07-01',
      routineId: 'rt1',
    });
  });

  it('records discovery health for every source, failed or not', async () => {
    discoverMock.mockResolvedValue(discovery({ error: 'selector matched nothing', queued: [], found: 0 }));

    const result = await runReportWatchScan({}, null, NOW);

    expect(recordHealthMock).toHaveBeenCalledOnce();
    expect(result.failed_sources).toEqual(['River Financial']);
    // A discovery failure does not attempt acquisition.
    expect(acquireMock).not.toHaveBeenCalled();
  });

  it('names sources that returned nothing — the silent-failure signal', async () => {
    discoverMock.mockResolvedValue(discovery({ found: 0, newCandidates: 0, queued: [] }));

    const result = await runReportWatchScan({}, null, NOW);
    expect(result.empty_sources).toEqual(['River Financial']);
  });

  it('honours the per-run acquisition budget', async () => {
    discoverMock.mockResolvedValue(
      discovery({ found: 3, queued: [queued('h1'), queued('h2'), queued('h3')] }),
    );

    await runReportWatchScan({ max_acquisitions_per_run: 2 }, null, NOW);
    expect(acquireMock).toHaveBeenCalledTimes(2);
  });

  it('skips candidates whose status is already terminal', async () => {
    // 'acquired', 'skipped' and 'duplicate' are terminal; 'failed' has spent
    // its retry budget. Re-working any of them would re-download the artefact.
    withCandidate('acquired');

    const result = await runReportWatchScan({}, null, NOW);

    expect(acquireMock).not.toHaveBeenCalled();
    expect(result.reports_acquired).toBe(0);
  });

  it('counts a duplicate without extracting or embedding', async () => {
    acquireMock.mockResolvedValue({
      outcome: 'duplicate', reportId: 'r-existing', contentHash: 'hash-a', head: {},
    });

    const result = await runReportWatchScan({}, null, NOW);

    expect(result.reports_duplicate).toBe(1);
    expect(extractMock).not.toHaveBeenCalled();
    expect(markDuplicateMock).toHaveBeenCalledWith('c1', 'r-existing');
  });

  it('records a skip with its reason and moves on', async () => {
    acquireMock.mockResolvedValue({ outcome: 'skipped', reason: 'too_large', head: {} });

    const result = await runReportWatchScan({}, null, NOW);

    expect(markSkippedMock).toHaveBeenCalledWith('c1', 'too_large');
    expect(result.reports_acquired).toBe(0);
    expect(result.reports_failed).toBe(0);
  });

  it('spends a retry attempt on a transport failure', async () => {
    acquireMock.mockResolvedValue({ outcome: 'failed', message: 'HTTP 503', head: {} });

    const result = await runReportWatchScan({}, null, NOW);

    expect(markAttemptFailedMock).toHaveBeenCalledWith('c1', 0, 'HTTP 503');
    expect(result.reports_failed).toBe(1);
  });

  it('names the source, URL and reason of each failure in the result', async () => {
    acquireMock.mockResolvedValue({ outcome: 'failed', message: 'HTTP 503', head: {} });

    const result = await runReportWatchScan({}, null, NOW);

    expect(result.failures).toEqual([
      {
        source: 'River Financial',
        url: 'https://river.com/files/a.pdf',
        stage: 'acquire',
        blocked: false,
        reason: 'HTTP 503',
      },
    ]);
  });

  it('gives the reason when a source fails at discovery', async () => {
    discoverMock.mockResolvedValue(discovery({ error: 'index_page: HTTP 500', queued: [], found: 0 }));

    const result = await runReportWatchScan({}, null, NOW);

    expect(result.failures).toEqual([
      { source: 'River Financial', url: null, stage: 'discover', blocked: false, reason: 'index_page: HTTP 500' },
    ]);
  });

  it('settles a blocked candidate at once, without counting it as a failure', async () => {
    // A 403 from bot protection answers the same way every day, so retrying it
    // only spends the acquisition budget the other sources need.
    acquireMock.mockResolvedValue({
      outcome: 'blocked',
      message: 'HTTP 403 from https://river.com/files/a.pdf',
      head: { status: 403 },
    });

    const result = await runReportWatchScan({}, null, NOW);

    expect(markBlockedMock).toHaveBeenCalledWith('c1', 'HTTP 403 from https://river.com/files/a.pdf');
    expect(markAttemptFailedMock).not.toHaveBeenCalled();
    expect(result.reports_blocked).toBe(1);
    expect(result.reports_failed).toBe(0);
    expect(result.failures).toEqual([
      expect.objectContaining({ stage: 'acquire', blocked: true, reason: 'HTTP 403 from https://river.com/files/a.pdf' }),
    ]);
  });

  it('treats a persist failure as a retryable attempt, not an acquisition', async () => {
    persistMock.mockResolvedValue({
      reportId: null, segments: 0, revisionOf: null, title: 'A report', publishedAt: null,
      error: 'unique violation',
    });

    const result = await runReportWatchScan({}, null, NOW);

    expect(result.reports_acquired).toBe(0);
    expect(result.reports_failed).toBe(1);
    expect(feedMock).not.toHaveBeenCalled();
  });

  it('returns an empty result rather than throwing when the source load fails', async () => {
    fakeSupabase.__setResponse('news_sources', { data: null, error: { message: 'boom' } });

    const result = await runReportWatchScan({}, null, NOW);
    expect(result.sources_scanned).toBe(0);
  });

  it('logs the run to agent_activity under rex', async () => {
    await runReportWatchScan({}, null, NOW);

    const activity = fakeSupabase.__buildersFor('agent_activity');
    expect(activity).toHaveLength(1);
    // 'rex' rather than a new roster name: the CHECK admits only the personas,
    // and widening three constraints for a log label is not worth it.
    expect(activity[0].insert.mock.calls[0][0]).toMatchObject({
      agent_name: 'rex',
      action: 'Report watch scan',
      status: 'auto',
    });
  });

  describe('a source bound to a research company', () => {
    const filing = {
      form: '8-K',
      accession: '0001193125-26-401111',
      items: ['8.01'],
      reportDate: '2026-09-29',
      filerName: 'Strategy Inc',
    };

    beforeEach(() => {
      fakeSupabase.__setResponse('news_sources', {
        data: [sourceRow({ name: 'EDGAR filings — Strategy Inc', detection_strategies: ['edgar'], research_company_id: 'co-strategy' })],
        error: null,
      });
      discoverMock.mockResolvedValue(
        discovery({ strategyUsed: 'edgar', queued: [{ ...queued(), discoveryMethod: 'edgar', filing }] }),
      );
      registerMock.mockResolvedValue({ ok: true, documentId: 'doc-1', created: true });
    });

    it('registers what it finds in research_documents, and never acquires it for the feed', async () => {
      const result = await runReportWatchScan({}, null, NOW);

      expect(registerMock).toHaveBeenCalledWith({
        companyId: 'co-strategy',
        url: 'https://river.com/files/a.pdf',
        filing,
        publishedAt: '2026-07-01',
      });
      expect(markRegisteredMock).toHaveBeenCalledWith('c1', 'doc-1');
      expect(result.documents_registered).toBe(1);
      expect(acquireMock).not.toHaveBeenCalled();
      expect(feedMock).not.toHaveBeenCalled();
    });

    it('does not count a filing that was already registered by hand', async () => {
      registerMock.mockResolvedValue({ ok: true, documentId: 'doc-by-hand', created: false });

      const result = await runReportWatchScan({}, null, NOW);

      expect(markRegisteredMock).toHaveBeenCalledWith('c1', 'doc-by-hand');
      expect(result.documents_registered).toBe(0);
    });

    it('spends a retry attempt when registration fails', async () => {
      registerMock.mockResolvedValue({ ok: false, error: 'research_documents insert: boom' });

      const result = await runReportWatchScan({}, null, NOW);

      expect(markAttemptFailedMock).toHaveBeenCalledWith('c1', 0, 'research_documents insert: boom');
      expect(result.reports_failed).toBe(1);
    });

    it('leaves a candidate it already registered alone', async () => {
      withCandidate('registered');

      await runReportWatchScan({}, null, NOW);

      expect(registerMock).not.toHaveBeenCalled();
    });
  });
});
