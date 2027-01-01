import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFakeSupabase, type FakeSupabaseClient } from '../../../test/mocks/supabase.js';

let fakeSupabase: FakeSupabaseClient;
vi.mock('@platform/db', () => ({
  get supabase() {
    return fakeSupabase;
  },
}));

const fetchJsonMock = vi.fn();
vi.mock('./http.js', () => ({
  fetchJson: (...args: unknown[]) => fetchJsonMock(...args),
  githubHeaders: () => ({}),
}));

const { releaseTarget, runReleaseNotesBackfill } = await import('./releaseNotesBackfill.js');

const OLD_NOTES = { mentions_security: true, mentions_breaking_change: false, advisory_ids: [] };

const change = {
  id: 'ch1',
  payload: {
    tag: '@ledgerhq/live-desktop@4.33.0',
    url: 'https://github.com/LedgerHQ/ledger-live/releases/tag/%40ledgerhq/live-desktop%404.33.0',
    notes: OLD_NOTES,
  },
};

beforeEach(() => {
  fakeSupabase = createFakeSupabase();
  fetchJsonMock.mockReset();
});

describe('releaseTarget', () => {
  it('reads owner and repo from the release URL and the tag from the payload', () => {
    expect(releaseTarget(change.payload)).toEqual({
      owner: 'LedgerHQ',
      repo: 'ledger-live',
      tag: '@ledgerhq/live-desktop@4.33.0',
    });
  });

  it('names nothing for a tag-only change or a non-GitHub URL', () => {
    expect(releaseTarget({ tag: 'v1', url: 'https://example.com/o/r/releases/tag/v1' })).toBeNull();
    expect(releaseTarget({ url: 'https://github.com/o/r/releases/tag/v1' })).toBeNull();
    expect(releaseTarget(null)).toBeNull();
  });
});

describe('runReleaseNotesBackfill', () => {
  it('writes the notes with highlights and clears the summary for narration again', async () => {
    fakeSupabase.__setResponses('ecosystem_changes', [
      { data: [change], error: null },
      { data: null, error: null },
    ]);
    fetchJsonMock.mockResolvedValue({ ok: true, data: { body: '- New fee screen\n- Fix Nano X pairing' } });

    expect(await runReleaseNotesBackfill()).toBe(1);
    expect(fetchJsonMock.mock.calls[0][0]).toBe(
      'https://api.github.com/repos/LedgerHQ/ledger-live/releases/tags/%40ledgerhq%2Flive-desktop%404.33.0'.replace(
        '%2F',
        '/',
      ),
    );
    expect(fakeSupabase.__buildersFor('ecosystem_changes')[1].update).toHaveBeenCalledWith({
      payload: {
        ...change.payload,
        notes: {
          mentions_security: false,
          mentions_breaking_change: false,
          advisory_ids: [],
          highlights: ['New fee screen', 'Fix Nano X pairing'],
        },
      },
      summary: null,
      narration_withheld_at: null,
    });
  });

  it('stops asking about a release that is gone, and retries one that only failed', async () => {
    fakeSupabase.__setResponses('ecosystem_changes', [
      { data: [change, { ...change, id: 'ch2' }], error: null },
      { data: null, error: null },
    ]);
    fetchJsonMock
      .mockResolvedValueOnce({ ok: false, error: { kind: 'not_found', message: '404' } })
      .mockResolvedValueOnce({ ok: false, error: { kind: 'rate_limit', message: '403' } });

    expect(await runReleaseNotesBackfill()).toBe(1);
    const updates = fakeSupabase.__buildersFor('ecosystem_changes').slice(1);
    expect(updates).toHaveLength(1);
    expect(updates[0].update).toHaveBeenCalledWith({
      payload: { ...change.payload, notes: { ...OLD_NOTES, highlights: [] } },
      summary: null,
      narration_withheld_at: null,
    });
  });
});
