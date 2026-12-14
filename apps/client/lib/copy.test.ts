import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/**
 * The copy rules from the launch plan's "Page copy" section, as a test.
 *
 * Two of the four rules are judgement (a lede in the reader's terms, a
 * guarantee stated once, where it changes how the page is used) and stay with
 * whoever writes the copy. The other two are lexical, so they are checked here:
 * no "not X but Y", "rather than" or "nothing here is", and no talk of how
 * Minute is built (narrators, materiality floors, series).
 *
 * Only copy is checked: JSX text, and string or template literals that contain
 * a space, which is what separates a sentence from a key, a class name or a
 * route. Comments are not copy, which is why this walks the syntax tree and
 * does not grep. A legitimate use goes on `EXEMPT` with a reason, never by
 * loosening a pattern.
 */
const APP_ROOT = fileURLToPath(new URL('..', import.meta.url));
const SCANNED = ['app', 'components', 'lib'];

export const BANNED: { name: string; pattern: RegExp }[] = [
  {
    name: '"not X but Y"',
    pattern: /\b(?:not|isn't|aren't|wasn't|weren't|don't|doesn't|didn't)\s[^.;:!?]{0,60}?\bbut\b/i,
  },
  { name: '"rather than"', pattern: /\brather than\b/i },
  { name: '"nothing here is"', pattern: /\bnothing here is\b/i },
  { name: 'narrators', pattern: /\bnarrat(?:or|ors|ion|ed|es|e)\b/i },
  { name: 'materiality floors', pattern: /\bmateriality\b|\bfloors?\b/i },
  { name: 'series', pattern: /\bseries\b/i },
];

/**
 * Copy that matches a pattern and is right anyway. Each entry names the file
 * (relative to apps/client), the text it allows (whitespace collapsed to single
 * spaces), and why.
 */
export const EXEMPT: { file: string; text: string; reason: string }[] = [
  {
    file: 'components/InformationNotice.tsx',
    text: 'nothing here is a recommendation',
    reason:
      'The information-only notice is compliance wording waiting on the adviser. Reword it '
      + 'there, then delete this entry, which goes red once the text changes.',
  },
];

export function violations(text: string): string[] {
  return BANNED.filter(({ pattern }) => pattern.test(text)).map(({ name }) => name);
}

/** Every piece of copy in a source file: JSX text, and literals with a space. */
export function copyStrings(source: string, fileName = 'file.tsx'): string[] {
  const kind = fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, kind);
  const out: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    if (ts.isJsxText(node)) {
      const text = node.getText().replace(/\s+/g, ' ').trim();
      if (text) out.push(text);
    } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (/\s/.test(node.text)) out.push(node.text);
    } else if (ts.isTemplateExpression(node)) {
      const parts = [node.head.text, ...node.templateSpans.map((span) => span.literal.text)];
      const text = parts.join(' ');
      if (/\s/.test(text)) out.push(text);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return joinConcatenations(file, out);
}

/**
 * Copy in this app is wrapped with `+` across lines, so a phrase can straddle
 * two literals ("... rather " + "than ..."). Each whole concatenation is
 * checked as one string as well as its parts.
 */
function joinConcatenations(file: ts.SourceFile, parts: string[]): string[] {
  const joined: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isBinaryExpression(node)
      && node.operatorToken.kind === ts.SyntaxKind.PlusToken
      && !(ts.isBinaryExpression(node.parent) && node.parent.operatorToken.kind === ts.SyntaxKind.PlusToken)
    ) {
      const pieces: string[] = [];
      const collect = (n: ts.Expression) => {
        if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken) {
          collect(n.left);
          collect(n.right);
        } else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
          pieces.push(n.text);
        }
      };
      collect(node);
      if (pieces.length > 1) joined.push(pieces.join(''));
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return [...parts, ...joined];
}

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...sourceFiles(full));
    else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) out.push(full);
  }
  return out;
}

describe('copy patterns', () => {
  it.each([
    ['A tool, not a verdict, but useful.', '"not X but Y"'],
    ["It isn't a forecast but a record.", '"not X but Y"'],
    ['Stated rather than implied.', '"rather than"'],
    ['Nothing here is advice.', '"nothing here is"'],
    ['The narrator writes the summary.', 'narrators'],
    ['Below the materiality floor.', 'materiality floors'],
    ['Each series has a source.', 'series'],
  ])('flags %j', (text, name) => {
    expect(violations(text)).toContain(name);
  });

  it.each([
    'Not yet published. Each Brief is kept here once it is.',
    'No figures are coming through at the moment.',
    'Changes at providers and on public registers.',
  ])('passes %j', (text) => {
    expect(violations(text)).toEqual([]);
  });

  it('reads JSX text and literals, and ignores comments, keys and imports', () => {
    const source = [
      "import { x } from 'not a thing but fine';",
      '// rather than a comment',
      "const key = 'series';",
      "const lede = 'One sentence, ' + 'rather than two.';",
      'const el = <p>Each series is dated</p>;',
    ].join('\n');
    const strings = copyStrings(source);
    expect(strings).toContain('Each series is dated');
    expect(strings).toContain('One sentence, rather than two.');
    expect(strings.join(' ')).not.toMatch(/a comment|not a thing/);
    expect(strings).not.toContain('series');
  });
});

describe("Minute's subscriber copy", () => {
  const found: { file: string; text: string; rules: string[] }[] = [];
  for (const dir of SCANNED) {
    for (const full of sourceFiles(join(APP_ROOT, dir))) {
      const file = relative(APP_ROOT, full);
      for (const text of copyStrings(readFileSync(full, 'utf8'), full)) {
        const rules = violations(text);
        if (rules.length === 0) continue;
        if (EXEMPT.some((e) => e.file === file && text.includes(e.text))) continue;
        found.push({ file, text, rules });
      }
    }
  }

  it('uses none of the banned constructions', () => {
    expect(found).toEqual([]);
  });

  it('exempts only text that still exists', () => {
    for (const e of EXEMPT) {
      const source = readFileSync(join(APP_ROOT, e.file), 'utf8').replace(/\s+/g, ' ');
      expect(source, `${e.file}: ${e.text}`).toContain(e.text);
      expect(e.reason, e.file).toMatch(/\S/);
    }
  });
});
