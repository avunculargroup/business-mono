import { createRealtimeClient, supabase } from '@platform/db';
import { rerunBriefHeadlines } from '../workflows/briefHeadlines/start.js';
import { subscribeWithReconnect } from './lib/realtimeChannel.js';
import { createLogger } from '../lib/logger.js';

const log = createLogger('brief-headlines-rerun');

// "Run Lex again" on HQ's /news/daily, for an edition that ran while the model
// was out of credit. The page can't reach the agents server over HTTP, so it
// INSERTs a brief_headline_rerun_requests row (status 'pending'); this listener
// claims it (pending → working), redoes the edition from the editor's picks,
// and resolves it to 'done' or 'failed' with a sentence the page shows. Same
// web → DB → agents pattern as contentImageRequestListener.

const realtime = createRealtimeClient();

const db = supabase;

// A request claimed but never resolved (crash, redeploy) is failed after this.
const STALE_WORKING_MS = 15 * 60 * 1000;
const RECONCILE_INTERVAL_MS = 5 * 60 * 1000;

export interface RerunRequestRow {
  id: string;
  status: string | null;
}

export interface RerunDeps {
  // A narrow fake stands in for the client in tests.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any;
  rerun: (editionId: string) => Promise<unknown>;
}

const liveDeps: RerunDeps = { db, rerun: rerunBriefHeadlines };

/**
 * Claim and run one pending request. The claim flips pending → working
 * conditionally, so a concurrent listener or the sweep cannot run it twice.
 * Never throws: a failure is written to the row for the page to show.
 */
export async function handleRerunRequestRow(row: RerunRequestRow, deps: RerunDeps = liveDeps): Promise<void> {
  if (row.status !== 'pending') return;

  const { data: claimed } = await deps.db
    .from('brief_headline_rerun_requests')
    .update({ status: 'working' })
    .eq('id', row.id)
    .eq('status', 'pending')
    .select('id, edition_id');
  const req = (claimed as Array<{ id: string; edition_id: string }> | null)?.[0];
  if (!req) return;

  log.info({ requestId: req.id, editionId: req.edition_id }, 'Lex re-run claimed');
  let failure: string | null = null;
  try {
    await deps.rerun(req.edition_id);
  } catch (err) {
    failure = (err instanceof Error ? err.message : String(err)).slice(0, 500);
    log.warn({ requestId: req.id, error: failure }, 'Lex re-run failed');
  }
  const { error } = await deps.db
    .from('brief_headline_rerun_requests')
    .update({ status: failure ? 'failed' : 'done', error: failure, completed_at: new Date().toISOString() })
    .eq('id', req.id);
  if (error) log.error({ error: error.message, requestId: req.id }, 'resolving Lex re-run failed');
}

/** Run requests left pending while the subscription was down, and fail stale ones. */
export async function reconcileRerunRequests(now: number = Date.now(), deps: RerunDeps = liveDeps): Promise<void> {
  const staleBefore = new Date(now - STALE_WORKING_MS).toISOString();
  const { error: staleErr } = await deps.db
    .from('brief_headline_rerun_requests')
    .update({ status: 'failed', error: 'Lex did not finish. Try again.', completed_at: new Date(now).toISOString() })
    .eq('status', 'working')
    .lt('updated_at', staleBefore);
  if (staleErr) log.warn({ error: staleErr.message }, 'failing stale Lex re-runs failed');

  const { data, error } = await deps.db.from('brief_headline_rerun_requests').select('id, status').eq('status', 'pending');
  if (error || !data) return;
  for (const row of data as RerunRequestRow[]) {
    await handleRerunRequestRow(row, deps);
  }
}

/** Subscribe to brief_headline_rerun_requests and run each new request. */
export function startBriefHeadlinesRerunListener(): void {
  subscribeWithReconnect({
    client: realtime,
    channelName: 'brief-headlines-rerun',
    logPrefix: '[brief-headlines-rerun]',
    onSubscribed: () => {
      log.info('listening for Lex re-run requests via Supabase Realtime');
      void reconcileRerunRequests();
    },
    attachHandlers: (channel) =>
      channel.on(
        'postgres_changes' as never,
        { event: 'INSERT', schema: 'public', table: 'brief_headline_rerun_requests' },
        async (payload: { eventType: string; new: RerunRequestRow }) => {
          await handleRerunRequestRow(payload.new);
        },
      ),
  });
  setInterval(() => {
    void reconcileRerunRequests().catch((err) => log.error({ err }, 'Lex re-run sweep failed'));
  }, RECONCILE_INTERVAL_MS).unref();
}
