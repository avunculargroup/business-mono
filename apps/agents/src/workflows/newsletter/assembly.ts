import type { ReviewedStory, SourceLink } from './schemas.js';

// Deterministic newsletter assembly. Pure + side-effect free so the template,
// placeholder resolution, and word-count flagging are unit-testable. Company
// details ({{abn}}, {{public_website}}, etc.) are resolved from a map keyed by
// company_profile's own column names (legal_name, trading_name, abn,
// public_website), merged with whatever free-form keys company_records still
// carries (tagline, ...). See lib/companyProfile.ts.

export type CompanyVars = Record<string, string>;

/** Count words in a markdown string (whitespace-delimited, tags stripped). */
export function countWords(text: string): number {
  const stripped = text.replace(/[#>*_`\-]/g, ' ').trim();
  if (!stripped) return 0;
  return stripped.split(/\s+/).length;
}

/**
 * Replace {{key}} placeholders from the supplied vars. Unknown placeholders are
 * removed (resolved to empty string) so no raw {{...}} leaks into the output.
 * Supports a few spec aliases ({{bts_abn}} → abn, {{website}} → public_website).
 */
export function resolvePlaceholders(template: string, vars: CompanyVars): string {
  const aliases: Record<string, string> = {
    bts_abn: 'abn',
    website: 'public_website',
  };
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_match, rawKey: string) => {
    const key = aliases[rawKey] ?? rawKey;
    return vars[key] ?? '';
  });
}

/** Story IDs whose word count exceeds the target by more than 30%. */
export function overLengthStoryIds(stories: ReviewedStory[], targetWordCount: number): string[] {
  const ceiling = targetWordCount * 1.3;
  return stories.filter((s) => s.word_count > ceiling).map((s) => s.story_id);
}

export interface AssembleArgs {
  title: string;
  date: Date;
  intro: string;
  outro: string;
  stories: ReviewedStory[]; // already in display order
  company: CompanyVars;
  /** Further reading links per story_id, shown under each story. */
  links?: Record<string, SourceLink[]>;
  /** A publication's own tagline; replaces the company tagline in the footer. */
  tagline?: string | null;
}

/** "Further reading: [A](url) · [B](url)", or '' when a story has no links. */
export function furtherReading(links: SourceLink[] | undefined): string {
  if (!links || links.length === 0) return '';
  const safe = links.filter((l) => /^https?:\/\//i.test(l.url));
  if (safe.length === 0) return '';
  const label = (t: string) => t.replace(/[\[\]]/g, '');
  return `Further reading: ${safe.map((l) => `[${label(l.title)}](${l.url})`).join(' · ')}`;
}

/** A line's words without markdown marks or trailing dashes and colons, for comparing headings. */
function bareHeading(line: string): string {
  return line
    .replace(/[#*_`]/g, '')
    .replace(/[\s—–:\-]+$/u, '')
    .trim()
    .toLowerCase();
}

/**
 * Drop a first line that only repeats the section's own heading. Charlie
 * sometimes opens the intro with "**From the team**" or a story with its own
 * title in bold, and the issue then showed the heading twice (26 Dec 2026).
 */
export function dropRepeatedHeading(text: string, heading: string): string {
  const trimmed = text.trim();
  const newline = trimmed.indexOf('\n');
  const first = newline === -1 ? trimmed : trimmed.slice(0, newline);
  if (bareHeading(first) !== bareHeading(heading)) return trimmed;
  return (newline === -1 ? '' : trimmed.slice(newline + 1)).trim();
}

function companyName(company: CompanyVars): string {
  return company['trading_name'] || company['legal_name'] || 'Bitcoin Treasury Solutions';
}

/** Assemble the full newsletter markdown from its parts. */
export function assembleNewsletter(args: AssembleArgs): string {
  const { title, date, intro, outro, stories, company } = args;
  const formattedDate = date.toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const name = companyName(company);

  const storyBlocks = stories
    .map((s) => {
      const reading = furtherReading(args.links?.[s.story_id]);
      return `## ${s.title}\n\n${dropRepeatedHeading(s.body, s.title)}${reading ? `\n\n${reading}` : ''}`;
    })
    .join('\n\n---\n\n');

  const footerTagline = args.tagline?.trim()
    ? `*${args.tagline.trim()}*\n`
    : company['tagline']
    ? `*${company['tagline']}*\n`
    : `*${name} helps Australian corporates navigate bitcoin treasury strategy.*\n`;
  const abn = company['abn'] ? `ABN ${company['abn']}` : '';
  const website = company['public_website'] ?? '';
  const footerMeta = [abn, website].filter(Boolean).join(' | ');

  return [
    `# ${title}`,
    `*${formattedDate} | ${name}*`,
    '',
    '---',
    '',
    // The intro opens the issue with no heading: Chris didn't like "From the
    // team" (28 Dec 2026). Drop it if Charlie writes it anyway.
    dropRepeatedHeading(intro, 'From the team'),
    '',
    '---',
    '',
    storyBlocks,
    '',
    '---',
    '',
    "## That's it for this issue",
    '',
    outro.trim(),
    '',
    footerTagline + (footerMeta ? `*${footerMeta}*` : ''),
    '',
  ].join('\n');
}
