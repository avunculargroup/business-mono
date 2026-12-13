import { describe, it, expect } from 'vitest';
import { EventEmitter } from 'node:events';
import { createMastraStorePool, MASTRA_PG_POOL_OPTIONS } from './mastraPgPool.js';

// Building a pg.Pool opens no connection, so these run without a database.
const URL = 'postgres://user:pass@localhost:5432/mastra';

describe('createMastraStorePool', () => {
  it('sets a keepalive and finite timeouts, so a dropped connection cannot hang a query forever', () => {
    const pool = createMastraStorePool(URL);
    expect(pool.options).toMatchObject({
      max: 10,
      idleTimeoutMillis: 10_000,
      ...MASTRA_PG_POOL_OPTIONS,
    });
    expect(MASTRA_PG_POOL_OPTIONS.query_timeout).toBeGreaterThan(0);
    expect(MASTRA_PG_POOL_OPTIONS.connectionTimeoutMillis).toBeGreaterThan(0);
  });

  it('logs an idle client error instead of letting it crash the process', () => {
    const pool = createMastraStorePool(URL);
    // An `error` event with no listener throws; with one, it returns.
    expect(() => pool.emit('error', new Error('terminating connection due to administrator command'))).not.toThrow();
  });

  it('logs an error on a checked-out client instead of letting it crash the process', () => {
    const pool = createMastraStorePool(URL);
    const client = new EventEmitter();
    pool.emit('connect', client);
    expect(() => client.emit('error', new Error('Connection terminated unexpectedly'))).not.toThrow();
  });
});
