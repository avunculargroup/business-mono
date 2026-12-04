// node --test .claude/skills/steward/scripts/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  globToRegExp,
  matchesAny,
  parseNameStatus,
  mergeChanges,
  computeObligations,
  isMentioned,
  parseMastraWorkflows,
  scanPremise,
  parseAgentExports,
} from './steward.mjs';

const map = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'doc-map.json'), 'utf8'));

test('globs: single star stays in a segment, double star spans zero or more', () => {
  assert.ok(globToRegExp('apps/*/README.md').test('apps/web/README.md'));
  assert.ok(!globToRegExp('apps/*/README.md').test('apps/web/x/README.md'));
  assert.ok(globToRegExp('docs/features/**/*spec*.md').test('docs/features/findings-engine-spec.md'));
  assert.ok(globToRegExp('docs/features/**/*spec*.md').test('docs/features/client-app/feature-spec.md'));
  assert.ok(globToRegExp('apps/web/app/(app)/**/page.tsx').test('apps/web/app/(app)/news/sources/page.tsx'));
  assert.ok(!globToRegExp('apps/web/app/(app)/**/page.tsx').test('apps/web/app/login/page.tsx'));
});

test('renames split into a delete and an add', () => {
  assert.deepEqual(parseNameStatus('R087\tdocs/a.md\tdocs/b.md\nM\tCLAUDE.md\n'), [
    { path: 'docs/a.md', status: 'D' },
    { path: 'docs/b.md', status: 'A' },
    { path: 'CLAUDE.md', status: 'M' },
  ]);
});

test('a branch addition stays an addition after a working-tree edit', () => {
  const merged = mergeChanges([{ path: 'x.ts', status: 'A' }], [{ path: 'x.ts', status: 'M' }]);
  assert.deepEqual(merged, [{ path: 'x.ts', status: 'A' }]);
});

test('a new listener opens the agents README, and touching it closes the obligation', () => {
  const add = [{ path: 'apps/agents/src/listeners/fooListener.ts', status: 'A' }];
  const open = computeObligations(add, map.rules).filter((o) => o.rule === 'listener-added');
  assert.equal(open.length, 1);
  assert.equal(open[0].state, 'open');
  const done = computeObligations([...add, { path: 'apps/agents/README.md', status: 'M' }], map.rules)
    .filter((o) => o.rule === 'listener-added');
  assert.equal(done[0].state, 'touched');
});

test('a listener test file or a plain edit triggers nothing', () => {
  const changes = [
    { path: 'apps/agents/src/listeners/fooListener.test.ts', status: 'A' },
    { path: 'apps/agents/src/listeners/signalListener.ts', status: 'M' },
  ];
  assert.equal(computeObligations(changes, map.rules).filter((o) => o.rule === 'listener-added').length, 0);
});

test('newsletterGate.ts is a routing helper, not a listener: no obligation and no inventory item', () => {
  const ob = computeObligations([{ path: 'apps/agents/src/listeners/newsletterGate.ts', status: 'A' }], map.rules)
    .filter((o) => o.rule === 'listener-added');
  assert.equal(ob.length, 0);
  const inv = map.inventories.find((i) => i.id === 'listeners');
  assert.ok(matchesAny('newsletterGate.ts', inv.exclude));
  assert.ok(!matchesAny('newsletterGateWeb.ts', inv.exclude));
});

test('a migration asks for schema.sql, the changelog and regenerated types', () => {
  const docs = computeObligations([{ path: 'supabase/migrations/20261204000000_x.sql', status: 'A' }], map.rules)
    .filter((o) => o.rule === 'migration').map((o) => o.doc);
  assert.deepEqual(docs, ['schema.sql', 'docs/schema-changes.md', 'packages/db/src/types/database.ts']);
});

test('one half of the token pair asks for the other half only', () => {
  const ob = computeObligations([{ path: 'packages/ui/src/tokens.css', status: 'M' }], map.rules)
    .filter((o) => o.rule === 'tokens');
  assert.deepEqual(ob.map((o) => [o.doc, o.state]), [['.claude/skills/bts-design/colors_and_type.css', 'open']]);
});

test('docs/README.md editing itself does not oblige itself', () => {
  assert.equal(computeObligations([{ path: 'docs/README.md', status: 'A' }], map.rules).length, 0);
});

test('mentions: words, packages and routes do not match prefixes', () => {
  assert.ok(isMentioned('pm', 'the `pm` workflow', 'word'));
  assert.ok(!isMentioned('pm', 'pmListener only', 'word'));
  assert.ok(!isMentioned('pm', 'run npm install', 'word'));
  assert.ok(isMentioned('ui', 'uses @platform/ui.', 'package'));
  assert.ok(!isMentioned('data', 'only @platform/data-fixtures here', 'package'));
  assert.ok(isMentioned('crm', 'see /crm/companies', 'route'));
  assert.ok(!isMentioned('news', 'see /newsletter', 'route'));
});

test('mastra workflows: reads the registration block, not the storage config', () => {
  const src = `storage: {\n    workflows: { workflowSnapshot: { maxAge: '30d' } },\n  },\n  workflows: {\n    recorder: recorderWorkflow,\n    pm: pmWorkflow, // note\n    newsletter,\n  },`;
  assert.deepEqual(parseMastraWorkflows(src), ['recorder', 'pm', 'newsletter']);
});

test('stale premise: live framing is a hit, a corrected line is counted not flagged', () => {
  const p = map.stalePremises.find((x) => x.id === 'licensing');
  const { hits, corrected } = scanPremise(
    'Lex — compliance review (AFSL/AR)\nThe gate serves a Service Statement, never an FSG.\nPlain line',
    p,
  );
  assert.equal(hits.length, 1);
  assert.equal(hits[0].line, 1);
  assert.equal(corrected, 1);
});

test('stale premise: a negation later in the line does not excuse it; one wrapped from the line before does', () => {
  const p = map.stalePremises.find((x) => x.id === 'licensing');
  const live = scanPremise('| Lex | Reviews drafts for AFSL/AR compliance. Logs verdicts; never auto-approves. |', p);
  assert.equal(live.hits.length, 1);
  const wrapped = scanPremise('BTS does not give financial advice and holds no\nAFS authorisation, so nothing here applies.', p);
  assert.equal(wrapped.hits.length, 0);
  assert.equal(wrapped.corrected, 1);
});

test('agent exports: persona names come from `new Agent`, not other exports', () => {
  const src = 'export const lex = new Agent({\n});\nexport const complianceVerdictSchema = z.object({});';
  assert.deepEqual(parseAgentExports(src), ['lex']);
});

test('every rule and inventory in doc-map.json is well formed', () => {
  for (const r of map.rules) {
    assert.ok(r.id && Array.isArray(r.when) && r.when.length && Array.isArray(r.check) && r.why, r.id);
    if (!r.check.length) assert.ok(r.note, `${r.id} has no docs, so needs a note`);
  }
  for (const i of map.inventories) assert.match(i.source, /^(dirs|agents|files|mastra-workflows|routes):/);
  assert.ok(matchesAny('docs/features/client-app/build-progress.md', map.appendOnly));
});
