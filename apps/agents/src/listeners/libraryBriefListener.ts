import { createRealtimeClient } from '@platform/db';
import { draftLibraryBrief } from '../workflows/libraryDraft/index.js';
import { subscribeWithReconnect } from './lib/realtimeChannel.js';
import { createLogger } from '../lib/logger.js';

const log = createLogger('library-brief');

// Web path for the Library drafting queue. /compliance can't reach the agents
// server over HTTP, so a founder's brief INSERTs a client_library_briefs row
// (status 'pending'); this listener claims it via Supabase Realtime and runs
// the drafting pass. "Try again" on a failed brief sets it back to 'pending',
// so updates are listened for as well as inserts.

const supabase = createRealtimeClient();

export interface LibraryBriefRow {
  id: string;
  status: string | null;
}

/**
 * Claim and draft one pending brief. The claim flips status pending → drafting
 * conditionally, so a concurrent listener (or the reconnect sweep) can't draft
 * the same brief twice. Exported for unit testing.
 */
export async function handleLibraryBriefRow(row: LibraryBriefRow): Promise<void> {
  if (row.status !== 'pending') return;

  const { data: claimed } = await supabase
    .from('client_library_briefs')
    .update({ status: 'drafting', error: null })
    .eq('id', row.id)
    .eq('status', 'pending')
    .select('id');
  if (!claimed || claimed.length === 0) return;

  log.info({ briefId: row.id }, 'drafting');
  await draftLibraryBrief(row.id);
}

/**
 * Sweep for briefs left 'pending' while the subscription was down: Realtime
 * only delivers events that occur while SUBSCRIBED. Exported for unit testing.
 */
export async function reconcilePendingBriefs(): Promise<void> {
  const { data, error } = await supabase
    .from('client_library_briefs')
    .select('id, status')
    .eq('status', 'pending');
  if (error || !data) return;
  // One at a time: each brief makes two model calls and reads up to eight
  // pages, and a seeded backlog arrives all at once.
  for (const row of data as LibraryBriefRow[]) {
    try {
      await handleLibraryBriefRow(row);
    } catch (err) {
      log.error({ err, briefId: row.id }, 'error reconciling brief');
    }
  }
}

/** Subscribe to client_library_briefs and draft any brief that becomes pending. */
export function startLibraryBriefListener(): void {
  subscribeWithReconnect({
    client: supabase,
    channelName: 'library-brief',
    logPrefix: '[library-brief]',
    onSubscribed: () => {
      log.info('listening for library briefs via Supabase Realtime');
      void reconcilePendingBriefs();
    },
    attachHandlers: (channel) =>
      channel.on(
        'postgres_changes' as never,
        { event: '*', schema: 'public', table: 'client_library_briefs' },
        async (payload: { eventType: string; new: LibraryBriefRow }) => {
          if (payload.eventType === 'DELETE') return;
          try {
            await handleLibraryBriefRow(payload.new);
          } catch (err) {
            log.error({ err }, 'error handling library brief');
          }
        },
      ),
  });
}
