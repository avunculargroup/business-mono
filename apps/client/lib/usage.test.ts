import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLIENT_SECTIONS, type ClientDataContext, type ClientSection } from '@platform/data';
import type { RouteKey } from './client-editions';

const afterMock = vi.fn();
let outsideScope = false;
vi.mock('next/server', () => ({
  after: (fn: () => unknown) => {
    if (outsideScope) throw new Error('`after` was called outside a request scope');
    afterMock(fn);
  },
}));

const { noteVisit } = await import('./usage');

const APP_ROOT = fileURLToPath(new URL('..', import.meta.url));
const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations/', import.meta.url));
const MIGRATION = join(MIGRATIONS, '20261214100000_client_usage_counts.sql');

/**
 * The section CHECK as it stands now: the newest migration that redefines it
 * by name (the glossary added a section), else the table's own definition.
 */
function sectionCheck(): string {
  const redefinitions = readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => readFileSync(join(MIGRATIONS, name), 'utf8'))
    .filter((text) => /ADD CONSTRAINT client_section_visits_section_check/.test(text));
  const newest = redefinitions.at(-1);
  if (newest) {
    const from = newest.indexOf('ADD CONSTRAINT client_section_visits_section_check');
    return newest.slice(from, newest.indexOf(');', from) + 2);
  }
  const sql = readFileSync(MIGRATION, 'utf8');
  const start = sql.indexOf('CREATE TABLE client_section_visits');
  return sql.slice(start, sql.indexOf(');', start));
}

// Compile-time: every route an edition can show is a section a visit can be
// recorded against. A new RouteKey that is not a ClientSection fails typecheck.
const _routesAreSections: readonly ClientSection[] = [] as RouteKey[];
void _routesAreSections;

function pages(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) pages(full, acc);
    else if (entry === 'page.tsx') acc.push(full);
  }
  return acc;
}

function fakeRepositories(recordVisit: ReturnType<typeof vi.fn>): ClientDataContext {
  return { writes: { recordVisit } } as unknown as ClientDataContext;
}

describe('the usage-count schema', () => {
  const sql = readFileSync(MIGRATION, 'utf8');
  const table = sql.slice(
    sql.indexOf('CREATE TABLE client_section_visits'),
    sql.indexOf(');', sql.indexOf('CREATE TABLE client_section_visits')),
  );

  it('constrains section to exactly CLIENT_SECTIONS', () => {
    const list = /CHECK \(section IN \(([\s\S]*?)\)\)/.exec(sectionCheck())?.[1] ?? '';
    const values = [...list.matchAll(/'([a-z_]+)'/g)].map((match) => match[1]);

    expect(values.sort()).toEqual([...CLIENT_SECTIONS].sort());
  });

  it('has no text column a sentence could land in, beyond the constrained section', () => {
    // Rule 1, as schema: the visit table records a count. A second TEXT
    // column — a path, a referrer, a note — is how that stops being true.
    const textColumns = [...table.matchAll(/^\s+(\w+)\s+(?:TEXT|VARCHAR|CHAR|JSONB?)\b/gim)].map(
      (match) => match[1],
    );

    expect(textColumns).toEqual(['section']);
  });

  it('lets subscribers insert their own rows and read none', () => {
    const policies = [...sql.matchAll(/CREATE POLICY "(\w+)" ON client_section_visits\s+FOR (\w+)/g)]
      .map((match) => `${match[1]}:${match[2]}`);

    expect(policies.sort()).toEqual([
      'client_section_visits_own_insert:INSERT',
      'client_section_visits_team:ALL',
    ]);
    expect(sql).not.toMatch(/auth\.role\(\)/);
  });
});

describe('every page counts its section', () => {
  const root = join(APP_ROOT, 'app/(app)');

  it('calls noteVisit with a known section on every gated page', () => {
    const missing: string[] = [];

    for (const file of pages(root)) {
      if (file.includes('not-in-edition')) continue;
      const section = /noteVisit\(repositories, '([a-z_]+)'\)/.exec(readFileSync(file, 'utf8'))?.[1];
      if (!section || !(CLIENT_SECTIONS as readonly string[]).includes(section)) {
        missing.push(file.replace(APP_ROOT, ''));
      }
    }

    expect(missing).toEqual([]);
  });
});

describe('noteVisit', () => {
  beforeEach(() => {
    afterMock.mockReset();
    outsideScope = false;
  });

  it('records the section once the response has gone', async () => {
    const recordVisit = vi.fn().mockResolvedValue(undefined);
    noteVisit(fakeRepositories(recordVisit), 'brief');

    expect(recordVisit).not.toHaveBeenCalled();
    await afterMock.mock.calls[0]?.[0]();
    expect(recordVisit).toHaveBeenCalledWith('brief');
  });

  it('swallows a failed insert', async () => {
    const recordVisit = vi.fn().mockRejectedValue(new Error('down'));
    noteVisit(fakeRepositories(recordVisit), 'prepare');

    await expect(afterMock.mock.calls[0]?.[0]()).resolves.toBeUndefined();
  });

  it('does nothing outside a request scope', () => {
    outsideScope = true;
    const recordVisit = vi.fn();

    expect(() => noteVisit(fakeRepositories(recordVisit), 'brief')).not.toThrow();
    expect(recordVisit).not.toHaveBeenCalled();
  });
});

describe('pack exports', () => {
  it('report that a pack went out and nothing it said', () => {
    // The page binds the action to the template slug, so the editor calls it
    // bare. Any argument here would be a value from the subscriber's side of
    // the two-layer model crossing to the server.
    const source = readFileSync(join(APP_ROOT, 'app/(app)/prepare/[slug]/PackEditor.tsx'), 'utf8');
    const calls = [...source.matchAll(/onExport\?*\.?\(([^)]*)\)/g)].map((match) => match[1]);

    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((args) => args === '')).toBe(true);
  });

  it('are bound to the slug on the server', () => {
    const page = readFileSync(join(APP_ROOT, 'app/(app)/prepare/[slug]/page.tsx'), 'utf8');
    expect(page).toMatch(/onExport=\{recordPackExport\.bind\(null, template\.slug\)\}/);
  });
});
