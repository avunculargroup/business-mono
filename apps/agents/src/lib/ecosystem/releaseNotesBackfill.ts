// One pass of reading release notes again for changes recorded before the
// notes' highlights were kept.
//
// Release changes recorded before 26 Dec 2026 carry the notes' flags but none
// of what the notes say changed, so their summaries read "X released version
// Y" and nothing more. This sweep fetches each such release once, writes the
// facts with highlights, and clears the summary so enrichment narrates it again
// from the fuller payload. It is bounded per run and finishes by itself: a
// change it has read carries `highlights` (empty when the release is gone),
// and is never selected again.

import { supabase } from '@platform/db';
import type { Json } from '@platform/db';
import { createLogger } from '../logger.js';
import { fetchJson, githubHeaders } from './http.js';
import { readReleaseNotes } from './releaseNotes.js';

const log = createLogger('ecosystem-notes-backfill');

const BATCH_LIMIT = 20;

export interface ReleaseTarget {
  owner: string;
  repo: string;
  tag: string;
}

/** The GitHub release a change's payload points at, or null when it names none. */
export function releaseTarget(payload: Record<string, unknown> | null): ReleaseTarget | null {
  if (!payload) return null;
  const url = typeof payload['url'] === 'string' ? payload['url'] : null;
  const tag = typeof payload['tag'] === 'string' ? payload['tag'] : null;
  if (!url || !tag) return null;

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.hostname !== 'github.com') return null;
  const [owner, repo, section] = parsed.pathname.split('/').filter(Boolean);
  if (!owner || !repo || section !== 'releases') return null;
  return { owner, repo, tag };
}

interface PendingChange {
  id: string;
  payload: Record<string, unknown> | null;
}

/** Re-read the notes of up to BATCH_LIMIT older release changes. Never throws. */
export async function runReleaseNotesBackfill(): Promise<number> {
  const { data, error } = await supabase
    .from('ecosystem_changes')
    .select('id, payload')
    .eq('change_type', 'release')
    .not('payload->notes', 'is', null)
    .is('payload->notes->highlights', null)
    .limit(BATCH_LIMIT);

  if (error) {
    log.error({ err: error }, 'failed to load release changes without highlights');
    return 0;
  }

  let updated = 0;
  for (const change of (data ?? []) as PendingChange[]) {
    const payload = change.payload ?? {};
    const target = releaseTarget(payload);
    const previous = (payload['notes'] ?? {}) as Record<string, unknown>;

    let notes: Record<string, unknown>;
    if (!target) {
      notes = { ...previous, highlights: [] };
    } else {
      const tagPath = target.tag.split('/').map(encodeURIComponent).join('/');
      const result = await fetchJson<{ body?: string | null }>(
        `https://api.github.com/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/releases/tags/${tagPath}`,
        githubHeaders(),
      );
      if (!result.ok) {
        // Transient: try again next run. Gone: stop asking.
        if (result.error.kind !== 'not_found') continue;
        notes = { ...previous, highlights: [] };
      } else {
        const read = readReleaseNotes(result.data.body);
        notes = read ? { ...read } : { ...previous, highlights: [] };
      }
    }

    const { error: updateError } = await supabase
      .from('ecosystem_changes')
      .update({
        payload: { ...payload, notes } as unknown as NonNullable<Json>,
        summary: null,
        // A fuller payload earns the narrator another try.
        narration_withheld_at: null,
      })
      .eq('id', change.id);
    if (updateError) {
      log.error({ err: updateError, changeId: change.id }, 'failed to write release highlights');
      continue;
    }
    updated += 1;
  }

  if (updated > 0) log.info({ updated }, 'release notes read again for highlights');
  return updated;
}
