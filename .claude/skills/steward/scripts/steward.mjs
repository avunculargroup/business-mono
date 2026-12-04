#!/usr/bin/env node
// Steward: the deterministic half of keeping docs in step with code.
//
// Computes, from git and the filesystem alone, three things the steward skill then acts on:
//   1. Obligations — docs a change should have touched, per the rules in ../doc-map.json.
//   2. Inventory gaps — agents, listeners, workflows, packages and routes that exist in code
//      but are not mentioned in the doc that owns their inventory.
//   3. Stale premises — lines in maintained docs that still carry a retired framing
//      (e.g. AFSL/AR language).
//
// It never edits anything and never decides whether a doc edit is right; that is the
// skill's job. Advisory: exits 0 unless --strict is passed and an obligation is open.
//
// Usage:
//   node .claude/skills/steward/scripts/steward.mjs            # change mode, base = merge-base with origin/main
//   node .claude/skills/steward/scripts/steward.mjs --base <ref>
//   node .claude/skills/steward/scripts/steward.mjs --all      # audit mode: whole repo
//   add --json for machine-readable output, --strict to exit 1 on open obligations

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const skillRoot = resolve(here, '..');

// ---------- pure helpers (exported for tests) ----------

// Glob to RegExp. A single star stays inside one path segment; a double star followed by a
// slash spans zero or more whole segments; a trailing double star matches anything.
export function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        if (glob[i + 2] === '/') { re += '(?:.*/)?'; i += 2; } else { re += '.*'; i += 1; }
      } else re += '[^/]*';
    } else if ('\\^$+?.()|{}[]'.includes(c)) re += '\\' + c;
    else re += c;
  }
  return new RegExp('^' + re + '$');
}

export const matchesAny = (path, globs = []) => globs.some((g) => globToRegExp(g).test(path));

/**
 * Parse `git diff --name-status` style lines into { path, status } with renames split
 * into a delete and an add, since a moved doc is both.
 */
export function parseNameStatus(text) {
  const out = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const [status, a, b] = line.split('\t');
    const s = status[0];
    if (s === 'R' || s === 'C') {
      if (s === 'R') out.push({ path: a, status: 'D' });
      out.push({ path: b, status: 'A' });
    } else out.push({ path: a, status: s });
  }
  return out;
}

/** Last status wins per path, so working-tree state overrides committed state. */
export function mergeChanges(...lists) {
  const m = new Map();
  for (const list of lists) for (const c of list) {
    const prev = m.get(c.path);
    // A file added on the branch then modified in the working tree is still an addition.
    m.set(c.path, prev?.status === 'A' && c.status === 'M' ? prev : c);
  }
  return [...m.values()];
}

/**
 * Apply rules to a change set. Returns one obligation per (rule, doc), with the triggering
 * paths and whether the change already touched that doc.
 */
export function computeObligations(changes, rules) {
  const touched = changes.filter((c) => c.status !== 'D').map((c) => c.path);
  const out = [];
  for (const rule of rules) {
    const triggers = changes.filter(
      (c) =>
        matchesAny(c.path, rule.when) &&
        !matchesAny(c.path, rule.exclude) &&
        (!rule.on || rule.on.includes(c.status)),
    );
    if (!triggers.length) continue;
    const trigPaths = new Set(triggers.map((t) => t.path));
    if (!rule.check.length) {
      out.push({ rule: rule.id, doc: null, state: 'note', kind: rule.kind ?? 'update', triggers: [...trigPaths], why: rule.why, note: rule.note });
      continue;
    }
    for (const doc of rule.check) {
      // Skip a doc that is the whole trigger (e.g. one half of the token pair asking for itself).
      if ([...trigPaths].every((p) => matchesAny(p, [doc]))) continue;
      const hit = touched.some((p) => matchesAny(p, [doc]));
      out.push({ rule: rule.id, doc, state: hit ? 'touched' : 'open', kind: rule.kind ?? 'update', triggers: [...trigPaths], why: rule.why, note: rule.note });
    }
  }
  return out;
}

/** Is `name` mentioned in `text`, under the given matching style? */
export function isMentioned(name, text, style) {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (style === 'package') return new RegExp(`@platform/${esc}(?![\\w-])`).test(text);
  if (style === 'route') return new RegExp(`/${esc}(?![\\w-])`).test(text);
  return new RegExp(`(?<![\\w-])${esc}(?![\\w-])`, 'i').test(text);
}

/** Keys of every multi-line `workflows: { key: ident, ... }` block in a Mastra index. */
export function parseMastraWorkflows(src) {
  const names = [];
  const block = /^\s*workflows:\s*\{\s*\n([\s\S]*?)^\s*\}/gm;
  for (const m of src.matchAll(block)) {
    for (const line of m[1].split('\n')) {
      const k = line.match(/^\s*(\w+)\s*(?::\s*\w+)?\s*,?\s*(?:\/\/.*)?$/);
      if (k) names.push(k[1]);
    }
  }
  return names;
}

/** Names an Agent is exported as (`export const rex = new Agent(`), so personas count as mentions. */
export function parseAgentExports(src) {
  return [...src.matchAll(/export const (\w+)\s*=\s*new Agent\b/g)].map((m) => m[1]);
}

/**
 * Matches of a stale premise, split into live hits and already-corrected ones. A match is
 * corrected only when a negation sits just before it (it may wrap the line): "holds no AFS
 * authorisation" is corrected, "AFSL/AR review … never auto-approves" is not.
 */
export function scanPremise(text, premise, before = 80, after = 12) {
  const re = new RegExp(premise.pattern, (premise.flags ?? '').replace('g', '') + 'g');
  const ok = premise.correctedIf ? new RegExp(premise.correctedIf, 'i') : null;
  const lines = text.split('\n');
  const starts = [];
  lines.reduce((off, l) => (starts.push(off), off + l.length + 1), 0);
  const lineOf = (idx) => { let i = 0; while (i + 1 < starts.length && starts[i + 1] <= idx) i++; return i; };
  const hitLines = new Set();
  const correctedLines = new Set();
  for (const m of text.matchAll(re)) {
    const ln = lineOf(m.index);
    const win = text.slice(Math.max(0, m.index - before), m.index + m[0].length + after);
    if (ok && ok.test(win)) correctedLines.add(ln);
    else hitLines.add(ln);
  }
  const hits = [...hitLines].sort((a, b) => a - b).map((i) => ({ line: i + 1, text: lines[i].trim().slice(0, 160) }));
  return { hits, corrected: [...correctedLines].filter((l) => !hitLines.has(l)).length };
}

// ---------- repo access ----------

function git(args, cwd) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
}

function resolveBase(root, explicit) {
  if (explicit) return explicit;
  for (const ref of ['origin/main', 'main']) {
    const mb = git(['merge-base', 'HEAD', ref], root)?.trim();
    if (mb) return mb;
  }
  return 'HEAD';
}

function collectChanges(root, base) {
  const committed = base === 'HEAD' ? '' : git(['diff', '--name-status', '-M', `${base}...HEAD`], root) ?? '';
  const working = git(['diff', '--name-status', '-M', 'HEAD'], root) ?? '';
  const untracked = (git(['ls-files', '--others', '--exclude-standard'], root) ?? '')
    .split('\n').filter(Boolean).map((path) => ({ path, status: 'A' }));
  return mergeChanges(parseNameStatus(committed), parseNameStatus(working), untracked);
}

function listRepoFiles(root) {
  return (git(['ls-files', '--cached', '--others', '--exclude-standard'], root) ?? '').split('\n').filter(Boolean);
}

const read = (root, p) => (existsSync(join(root, p)) ? readFileSync(join(root, p), 'utf8') : null);
const isDir = (p) => existsSync(p) && statSync(p).isDirectory();

function inventoryItems(root, inv, files) {
  const [kind, target] = inv.source.split(/:(.*)/s);
  const abs = join(root, target);
  if (kind === 'dirs') {
    return isDir(abs) ? readdirSync(abs).filter((d) => isDir(join(abs, d))).map((d) => ({ name: d, path: `${target}/${d}` })) : [];
  }
  if (kind === 'agents') {
    if (!isDir(abs)) return [];
    return readdirSync(abs).filter((d) => isDir(join(abs, d))).map((d) => {
      const src = read(root, `${target}/${d}/index.ts`) ?? '';
      return { name: d, aliases: parseAgentExports(src), path: `${target}/${d}` };
    });
  }
  if (kind === 'files') {
    return files
      .filter((f) => globToRegExp(target).test(f) && !matchesAny(basename(f), inv.exclude))
      .map((f) => ({ name: basename(f).replace(/\.[^.]+$/, ''), path: f }));
  }
  if (kind === 'mastra-workflows') {
    const src = read(root, target);
    return src ? parseMastraWorkflows(src).map((name) => ({ name, path: target })) : [];
  }
  if (kind === 'routes') {
    if (!isDir(abs)) return [];
    return readdirSync(abs)
      .filter((d) => isDir(join(abs, d)) && !d.startsWith('(') && !d.startsWith('_') && !d.startsWith('['))
      .filter((d) => files.some((f) => f.startsWith(`${target}/${d}/`) && f.endsWith('/page.tsx')))
      .map((d) => ({ name: d, path: `${target}/${d}` }));
  }
  throw new Error(`unknown inventory source kind: ${kind}`);
}

// ---------- main ----------

export function run({ root, base, all }) {
  const map = JSON.parse(readFileSync(join(skillRoot, 'doc-map.json'), 'utf8'));
  const files = listRepoFiles(root);
  const changes = all ? [] : collectChanges(root, base);
  const changedPaths = new Set(changes.map((c) => c.path));

  const obligations = all ? [] : computeObligations(changes, map.rules);

  const gaps = [];
  for (const inv of map.inventories) {
    const doc = read(root, inv.doc);
    if (doc == null) continue;
    for (const item of inventoryItems(root, inv, files)) {
      if ([item.name, ...(item.aliases ?? [])].some((n) => isMentioned(n, doc, inv.match))) continue;
      // Change mode reports only gaps this change introduced; the rest is pre-existing drift.
      const introduced = [...changedPaths].some((p) => p === item.path || p.startsWith(item.path + '/'));
      if (all || introduced) gaps.push({ inventory: inv.id, name: item.name, aliases: item.aliases, path: item.path, doc: inv.doc });
    }
  }

  const docsToScan = all
    ? files.filter((f) => matchesAny(f, map.maintainedDocs))
    : [...changedPaths].filter((f) => matchesAny(f, map.maintainedDocs) && existsSync(join(root, f)));
  const premises = [];
  for (const f of docsToScan) {
    const text = read(root, f);
    for (const p of map.stalePremises) {
      const { hits, corrected } = scanPremise(text, p);
      if (hits.length) premises.push({ premise: p.id, doc: f, hits, corrected, why: p.why });
    }
  }

  const guarded = all ? [] : changes
    .filter((c) => c.status !== 'A' && (matchesAny(c.path, map.pointInTime) || matchesAny(c.path, map.appendOnly)))
    .map((c) => ({ doc: c.path, genre: matchesAny(c.path, map.appendOnly) ? 'append-only' : 'point-in-time' }));

  return { mode: all ? 'audit' : 'change', base: all ? null : base, changed: changes.length, obligations, gaps, premises, guarded };
}

export function format(r) {
  const L = [];
  L.push(`Steward — ${r.mode} mode${r.base ? ` (base ${r.base.slice(0, 12)}, ${r.changed} files changed)` : ''}`);
  const open = r.obligations.filter((o) => o.state === 'open');
  const quiet = !open.length && !r.gaps.length && !r.premises.length && !r.guarded.length && !r.obligations.some((o) => o.state === 'note');
  if (quiet) {
    L.push('', r.mode === 'change' && r.changed === 0 ? 'No changes against base.' : 'Nothing to do. Docs in step.');
    return L.join('\n');
  }
  if (r.obligations.length) {
    L.push('', '## Obligations');
    const byRule = new Map();
    for (const o of r.obligations) byRule.set(o.rule, [...(byRule.get(o.rule) ?? []), o]);
    for (const [rule, os] of byRule) {
      const t = os[0].triggers;
      L.push(`- ${rule} (${os[0].kind}) ← ${t.slice(0, 3).join(', ')}${t.length > 3 ? ` +${t.length - 3}` : ''}`);
      for (const o of os) if (o.doc) L.push(`    [${o.state === 'open' ? 'OPEN' : 'done'}] ${o.doc}`);
      L.push(`    ${os[0].note ?? os[0].why}`);
    }
  }
  if (r.gaps.length) {
    L.push('', `## Inventory gaps${r.mode === 'change' ? ' introduced by this change' : ''}`);
    for (const g of r.gaps) L.push(`- ${g.doc} does not mention ${g.inventory} \`${g.name}\`${g.aliases?.length ? ` (exported as ${g.aliases.join(', ')})` : ''} — ${g.path}`);
  }
  if (r.premises.length) {
    L.push('', '## Stale premises');
    for (const p of r.premises) {
      L.push(`- ${p.doc} — ${p.hits.length} line(s)${p.corrected ? `, ${p.corrected} already corrected` : ''}`);
      for (const h of p.hits.slice(0, 6)) L.push(`    L${h.line}: ${h.text}`);
      if (p.hits.length > 6) L.push(`    …${p.hits.length - 6} more`);
    }
    L.push(`  Why: ${r.premises[0].why}`);
  }
  if (r.guarded.length) {
    L.push('', '## Guarded docs edited (confirm appended, not rewritten)');
    for (const g of r.guarded) L.push(`- ${g.doc} (${g.genre})`);
  }
  return L.join('\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const root = (git(['rev-parse', '--show-toplevel'], process.cwd()) ?? process.cwd()).trim();
  const all = args.includes('--all');
  const bi = args.indexOf('--base');
  const base = all ? null : resolveBase(root, bi >= 0 ? args[bi + 1] : null);
  const result = run({ root, base, all });
  process.stdout.write((args.includes('--json') ? JSON.stringify(result, null, 2) : format(result)) + '\n');
  if (args.includes('--strict') && result.obligations.some((o) => o.state === 'open' && o.kind === 'update')) process.exit(1);
}
