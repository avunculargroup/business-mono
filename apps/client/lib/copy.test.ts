import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/**
 * The copy lint: constructions Minute's copy does not use.
 *
 * The 2026-12-14 rewrite took out copy that described how Minute was built
 * (narrators, materiality floors, series) and copy that argued with a position
 * nobody had taken ("not X but Y", "rather than", "nothing here is"). Nothing
 * stopped either from coming back, so this fails the build when one does.
 *
 * It reads the text a subscriber can see: every string literal, template
 * literal and piece of JSX text in the app's own source, tests excluded.
 * Comments are not text, so they are not read. Neighbouring strings in one
 * array or call, such as the lines of a pack appendix, are also read joined,
 * so a phrase split across two lines is still caught. So are the text pieces
 * of one JSX element, with "…" standing in for each expression between them.
 *
 * Not covered: copy that lives in the database (the Brief's narration, the
 * Service Statement, the Prepare templates, Library entries). Those are
 * written by agents or through `/compliance`, not in this source tree.
 */
const APP_ROOT = fileURLToPath(new URL('..', import.meta.url));
const SOURCE_DIRS = ['app', 'components', 'lib'];
const SKIP_DIRS = new Set(['node_modules', '.next']);

const BANNED: { name: string; pattern: RegExp }[] = [
  { name: '"not X but Y"', pattern: /\b(?:not|\w+n't)\s[^.;:!?]{0,80}?\bbut\b/i },
  { name: '"rather than"', pattern: /\brather than\b/i },
  { name: '"nothing here is"', pattern: /\bnothing here(?: is|'s)\b/i },
  { name: 'talk of narrators', pattern: /\bnarrat(?:or|ors|ion|ions|ed|es|e|ing)\b/i },
  { name: 'talk of materiality floors', pattern: /\bmateriality floors?\b/i },
  { name: 'talk of series', pattern: /\bseries\b/i },
];

/**
 * Copy that breaks a rule and is staying for now, each with its reason. Keep
 * this short: an entry here is a decision, not a way to make the build green.
 * An entry that no longer matches anything fails the build too, so a fixed
 * line takes its exception with it.
 */
const EXCEPTIONS: { file: string; rule: string; reason: string }[] = [
  {
    file: 'components/InformationNotice.tsx',
    rule: '"nothing here is"',
    reason:
      'The information-only notice carries the not-advice position, which waits on the adviser '
      + '(build-progress, 2026-12-14 copy rewrite). Its wording changes with the adviser, not here.',
  },
];

function sourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) sourceFiles(full, acc);
    else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry) && !entry.endsWith('.d.ts')) {
      acc.push(full);
    }
  }
  return acc;
}

/** `parts` is set on joined text: the pieces it was joined from. */
type Text = { line: number; text: string; parts?: string[] };

function literalText(node: ts.Node): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) {
    return node.head.text + node.templateSpans.map((span) => ` … ${span.literal.text}`).join('');
  }
  return null;
}

/** Every piece of text in one file, with the line it starts on. */
function textsOf(fileName: string, source: string): Text[] {
  const file = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const texts: Text[] = [];
  const lineOf = (node: ts.Node) => file.getLineAndCharacterOfPosition(node.getStart()).line + 1;

  /** Runs of neighbouring literals, read as one line of text. */
  const joinRuns = (nodes: readonly ts.Node[]) => {
    let run: ts.Node[] = [];
    const flush = () => {
      if (run.length > 1) {
        const parts = run.map((n) => literalText(n) as string);
        texts.push({ line: lineOf(run[0]), text: parts.join(' '), parts });
      }
      run = [];
    };
    for (const node of nodes) {
      if (literalText(node) === null) flush();
      else run.push(node);
    }
    flush();
  };

  const visit = (node: ts.Node): void => {
    // Module specifiers are paths, not copy.
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;

    const literal = literalText(node);
    if (literal !== null) texts.push({ line: lineOf(node), text: literal });
    else if (ts.isJsxText(node) && node.text.trim()) texts.push({ line: lineOf(node), text: node.text });

    if (ts.isArrayLiteralExpression(node)) joinRuns(node.elements);
    if (ts.isCallExpression(node)) joinRuns(node.arguments);
    if (ts.isJsxElement(node) && node.children.length > 1) {
      const joined = node.children
        .map((child) => (ts.isJsxText(child) ? child.text : ' … '))
        .join('');
      const parts = node.children.filter(ts.isJsxText).map((child) => child.text);
      if (parts.length > 0) texts.push({ line: lineOf(node), text: joined, parts });
    }

    ts.forEachChild(node, visit);
  };
  visit(file);

  const flat = (text: string) => text.replace(/\s+/g, ' ');
  return texts.map((t) => ({ line: t.line, text: flat(t.text), parts: t.parts?.map(flat) }));
}

/** One line per hit: file, line, rule and the words that matched. */
function lint(fileName: string, source: string): { line: number; rule: string; match: string }[] {
  const hits: { line: number; rule: string; match: string }[] = [];
  for (const { line, text, parts } of textsOf(fileName, source)) {
    for (const { name, pattern } of BANNED) {
      const match = text.match(pattern);
      if (!match) continue;
      // Joined text only counts where no single part already did.
      if (parts?.some((part) => pattern.test(part))) continue;
      hits.push({ line, rule: name, match: match[0] });
    }
  }
  return hits;
}

describe('the copy lint', () => {
  it('catches each rule, in a string, a template, JSX text and lines split across literals', () => {
    const cases: [string, string, string][] = [
      ['a.ts', `const x = 'It is not a forecast but a record.';`, '"not X but Y"'],
      ['a.ts', 'const x = `This isn\'t ${a} but ${b}.`;', '"not X but Y"'],
      ['a.tsx', `const x = <p>Not a forecast, {b} but a record.</p>;`, '"not X but Y"'],
      ['a.ts', `lines.push('Selected by the author rather', 'than bound.');`, '"rather than"'],
      ['a.tsx', `const x = <p>Nothing here is advice.</p>;`, '"nothing here is"'],
      ['a.ts', `const x = { lede: 'Our narrator writes it each morning.' };`, 'talk of narrators'],
      ['a.ts', `const x = ['Nothing cleared the materiality floor today.'];`, 'talk of materiality floors'],
      ['a.tsx', `const x = <th>Series</th>;`, 'talk of series'],
    ];
    for (const [fileName, source, rule] of cases) {
      expect(lint(fileName, source).map((hit) => hit.rule), source).toContain(rule);
    }
  });

  it('leaves comments, identifiers and import paths alone', () => {
    const source = [
      `import { series } from './series';`,
      `// The narrator's output, rather than the raw series.`,
      `/* nothing here is copy */`,
      `const colSeries = series.length;`,
      `const ok = 'A quiet day: no change was large enough to report.';`,
    ].join('\n');
    expect(lint('a.ts', source)).toEqual([]);
  });

  it("finds none of the banned constructions in Minute's copy", () => {
    const found: string[] = [];
    const excused = new Set<string>();

    for (const dir of SOURCE_DIRS) {
      for (const path of sourceFiles(join(APP_ROOT, dir))) {
        const file = relative(APP_ROOT, path);
        for (const hit of lint(path, readFileSync(path, 'utf8'))) {
          const exception = EXCEPTIONS.find((e) => e.file === file && e.rule === hit.rule);
          if (exception) excused.add(`${exception.file}|${exception.rule}`);
          else found.push(`${file}:${hit.line} uses ${hit.rule}: "${hit.match}"`);
        }
      }
    }

    expect(found, `Banned copy found:\n${found.join('\n')}`).toEqual([]);

    const stale = EXCEPTIONS.filter((e) => !excused.has(`${e.file}|${e.rule}`));
    expect(stale, 'An exception no longer matches anything: remove it from EXCEPTIONS').toEqual([]);
  });
});
