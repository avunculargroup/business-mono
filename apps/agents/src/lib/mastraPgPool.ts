import pg from 'pg';
import { createLogger, describeError } from './logger.js';

const log = createLogger('mastra-pg-pool');

/**
 * Connection settings that stop a dropped Mastra Postgres connection from
 * hanging forever. Without them, a query in flight when the database restarts
 * (e.g. a Postgres upgrade on MASTRA_DB_URL) can wait on a dead socket
 * indefinitely: no error, no result. Mastra's scheduler runs one tick at a
 * time and skips a tick while the last is still pending, so one hung query
 * stopped every routine for a day in Dec 2026 while the rest of the server
 * kept working.
 *
 * - keepAlive with a short initial delay makes the OS notice a dead socket in
 *   minutes rather than the Linux default of two hours.
 * - query_timeout is the backstop: a query still waiting after it fails, and
 *   Mastra already recovers from a failed tick. Generous enough for the
 *   bounded batch deletes in pruneStorageWorkflow.
 * - connectionTimeoutMillis bounds acquiring a connection; PostgresStore's own
 *   connection-string pool sets none, so pg's default (wait forever) applied.
 */
export const MASTRA_PG_POOL_OPTIONS = {
  keepAlive: true,
  keepAliveInitialDelayMillis: 10_000,
  query_timeout: 5 * 60_000,
  connectionTimeoutMillis: 10_000,
} as const;

/**
 * The pool for PostgresStore. Mastra builds its own pool from a connection
 * string but accepts none of the options above, so we build it here with the
 * same size and idle timeout it would have used (10, 10s).
 *
 * Mastra attaches error listeners only to pools it builds, so they are added
 * here too: pg emits `error` on a client whose connection drops, and an
 * `error` event with no listener is an uncaughtException that kills the process.
 */
export function createMastraStorePool(connectionString: string): pg.Pool {
  const pool = new pg.Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 10_000,
    ...MASTRA_PG_POOL_OPTIONS,
  });
  pool.on('error', (err) => {
    log.warn({ error: describeError(err) }, 'idle client error; pool discards it and reconnects on next checkout');
  });
  pool.on('connect', (client) => {
    client.on('error', (err) => {
      log.warn({ error: describeError(err) }, 'client error; pool discards this connection');
    });
  });
  return pool;
}
