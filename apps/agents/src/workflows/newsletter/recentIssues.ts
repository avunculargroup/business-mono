/**
 * The last couple of issues, so a new one neither repeats their stories nor
 * reuses their wording. Chris asked for this on 28 Dec 2026: "a new newsletter
 * looks at the previous couple as part of the process, and avoids duplication
 * in stories and language/phrasing".
 *
 * Pure helpers, so the parsing and the phrase check are unit-tested. The
 * workflow loads the issues (index.ts) and uses these in three places: Rex
 * sees the earlier stories when he picks, Charlie sees the earlier wording when
 * he drafts, and any long phrase a draft still shares with them goes back to
 * Charlie once and then to the editor.
 */

export interface PastIssue {
  title: string;
  intro: string;
  stories: Array<{ heading: string; body: string }>;
  outro: string;
}

const INTRO_HEADINGS = ['from the team'];
const OUTRO_HEADING = /^that'?s it/i;

/** Strip the bits of a section that aren't the writer's own prose. */
function prose(section: string): string {
  return section
    .split('\n')
    .filter((line) => {
      const t = line.trim();
      if (t === '---') return false;
      if (/^further reading:/i.test(t)) return false;
      // Footer lines in italics (tagline, ABN and website).
      if (/^\*[^*].*\*$/.test(t)) return false;
      return true;
    })
    .join('\n')
    .trim();
}

/** Split a saved issue's markdown into its intro, stories and outro. */
export function parseIssue(markdown: string): PastIssue {
  const text = markdown.replace(/\r\n/g, '\n');
  const titleMatch = /^#\s+(.+)$/m.exec(text);
  const parts = text.split(/^(?=## )/m);
  const head = parts[0]?.startsWith('## ') ? '' : parts.shift() ?? '';

  // An issue with no intro heading has its intro straight under the title
  // and date line.
  let intro = prose(
    head
      .split('\n')
      .filter((l) => !/^#\s/.test(l.trim()) && !/^\*[^*].*\*$/.test(l.trim()))
      .join('\n'),
  );
  const stories: PastIssue['stories'] = [];
  let outro = '';
  for (const part of parts) {
    const newline = part.indexOf('\n');
    const heading = (newline === -1 ? part : part.slice(0, newline)).replace(/^##\s+/, '').trim();
    const body = prose(newline === -1 ? '' : part.slice(newline + 1));
    if (INTRO_HEADINGS.includes(heading.toLowerCase())) intro = [intro, body].filter(Boolean).join('\n\n');
    else if (OUTRO_HEADING.test(heading)) outro = body;
    else if (heading) stories.push({ heading, body });
  }
  return { title: titleMatch?.[1]?.trim() ?? '', intro, stories, outro };
}

/** The first sentence of a paragraph, for a one-line reminder of a story. */
function firstSentence(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const end = flat.search(/[.?](\s|$)/);
  const sentence = end === -1 ? flat : flat.slice(0, end + 1);
  return sentence.length > 220 ? `${sentence.slice(0, 217)}…` : sentence;
}

/** The earlier issues' stories, one line each, for story selection. */
export function pastStoriesBrief(issues: PastIssue[]): string {
  return issues
    .map((issue) => {
      const lines = issue.stories.map((s) => `- ${s.heading}: ${firstSentence(s.body)}`);
      return `${issue.title || 'An earlier issue'}\n${lines.join('\n') || '- (no stories)'}`;
    })
    .join('\n\n');
}

// Room for the earlier wording in each drafting prompt, per issue.
const PROSE_CHARS_PER_ISSUE = 6000;

/** The earlier issues' own wording, for drafting. */
export function pastProseBrief(issues: PastIssue[], charsPerIssue = PROSE_CHARS_PER_ISSUE): string {
  return issues
    .map((issue) => {
      const text = [
        issue.intro,
        ...issue.stories.map((s) => `${s.heading}\n${s.body}`),
        issue.outro,
      ]
        .filter(Boolean)
        .join('\n\n');
      const cut = text.length > charsPerIssue ? `${text.slice(0, charsPerIssue)}…` : text;
      return `--- ${issue.title || 'An earlier issue'} ---\n${cut}`;
    })
    .join('\n\n');
}

function words(text: string): string[] {
  return (
    text
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .match(/[a-z0-9$%'.]+/g) ?? []
  )
    .map((w) => w.replace(/^[.']+|[.']+$/g, ''))
    .filter(Boolean);
}

// A phrase counts as reused at this many words in a row. Short enough to catch
// a recycled turn of phrase, long enough that names and stock terms ("the
// Reserve Bank of Australia") don't count.
export const REPEAT_PHRASE_WORDS = 6;
const MAX_PHRASES = 8;

/**
 * Runs of at least REPEAT_PHRASE_WORDS words that `text` shares with the
 * earlier issues' prose, longest first, each as it reads in lower case.
 */
export function repeatedPhrases(text: string, issues: PastIssue[], n = REPEAT_PHRASE_WORDS): string[] {
  const past = new Set<string>();
  for (const issue of issues) {
    for (const part of [issue.intro, issue.outro, ...issue.stories.map((s) => s.body)]) {
      const w = words(part);
      for (let i = 0; i + n <= w.length; i++) past.add(w.slice(i, i + n).join(' '));
    }
  }
  if (past.size === 0) return [];

  const w = words(text);
  const phrases: string[] = [];
  let i = 0;
  while (i + n <= w.length) {
    if (!past.has(w.slice(i, i + n).join(' '))) {
      i++;
      continue;
    }
    // Extend the run as long as each next window also appeared before.
    let end = i + n;
    while (end < w.length && past.has(w.slice(end - n + 1, end + 1).join(' '))) end++;
    phrases.push(w.slice(i, end).join(' '));
    i = end;
  }
  return [...new Set(phrases)].sort((a, b) => b.length - a.length).slice(0, MAX_PHRASES);
}
