// Pure helpers for the newsletter review pane on /content. The run row carries
// the gate's Signal message and the draft markdown; these turn them into the
// pieces the pane lays out. The message formats are built in
// apps/agents/src/workflows/newsletter/messages.ts (buildGate1Message,
// buildGate2Message) and the draft in assembly.ts: a change there may need one here.

/** The `?item=` value that opens the newsletter review in the inbox's draft pane. */
export const NEWSLETTER_ITEM = 'newsletter-review';

export const NEWSLETTER_STEPS = ['Stories', 'Drafting', 'Your review', 'In Mailjet'] as const;

/** Which of NEWSLETTER_STEPS (1 to 4) a run's status sits at. A running run is
 *  between gates: before gate 1 it is still on stories, after it is drafting. */
export function stepOf(status: string, passedGate1: boolean): number {
  if (status === 'suspended_gate1') return 1;
  if (status === 'suspended_gate2' || status === 'suspended_hold') return 3;
  if (status === 'completed') return 4;
  return passedGate1 ? 2 : 1;
}

export interface ShortlistStory {
  id: string;
  title: string;
  angle: string;
  dataCompleteness: number;
  needsResearch: boolean;
}

/** The gate-1 shortlist saved on newsletter_runs.shortlist, split into Rex's
 *  picks (in his order) and the spares. Null when the run has none saved
 *  (runs from before it was saved, or the column's old empty-array default). */
export function readShortlist(value: unknown): { picks: ShortlistStory[]; spares: ShortlistStory[] } | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as { recommended?: unknown; candidates?: unknown };
  if (!Array.isArray(v.recommended) || !Array.isArray(v.candidates)) return null;
  const stories: ShortlistStory[] = [];
  for (const c of v.candidates) {
    if (!c || typeof c !== 'object') continue;
    const r = c as Record<string, unknown>;
    if (typeof r.story_id !== 'string' || typeof r.working_title !== 'string') continue;
    stories.push({
      id: r.story_id,
      title: r.working_title,
      angle: typeof r.angle === 'string' ? r.angle : '',
      dataCompleteness: typeof r.data_completeness === 'number' ? r.data_completeness : 0,
      needsResearch: r.needs_research === true,
    });
  }
  const byId = new Map(stories.map((s) => [s.id, s]));
  const picks = v.recommended
    .map((id) => (typeof id === 'string' ? byId.get(id) : undefined))
    .filter((s): s is ShortlistStory => Boolean(s));
  const pickIds = new Set(picks.map((s) => s.id));
  return { picks, spares: stories.filter((s) => !pickIds.has(s.id)) };
}

export interface ScorecardLine {
  /** The story's number, as a revision names it. */
  number: number;
  title: string;
  /** "9/10", "Review unavailable", or "Draft missing". */
  score: string;
  /** Charlie wrote no body for this story. */
  missing: boolean;
  /** Over length or failed the editorial gate. */
  flagged: boolean;
}

const SCORE_LINE = /^Story (\d+) "(.*)" — (.+?)( ⚠️)?$/;

/** The gate-2 message's editorial scorecard, one line per story. */
export function parseScorecard(message: string | null): ScorecardLine[] {
  if (!message) return [];
  const out: ScorecardLine[] = [];
  for (const line of message.split('\n')) {
    const m = SCORE_LINE.exec(line.trim());
    if (!m) continue;
    const score = m[3]!.trim();
    out.push({
      number: Number(m[1]),
      title: m[2]!,
      score: score === 'review unavailable' ? 'Review unavailable' : score === 'draft missing' ? 'Draft missing' : score,
      flagged: Boolean(m[4]),
      missing: score === 'draft missing',
    });
  }
  return out;
}

/**
 * The figures to check, by story number: the agents list the figures in each
 * story that no source behind it gives (apps/agents/src/workflows/newsletter/
 * messages.ts, FIGURES_TO_CHECK), one line per story under the scorecard.
 */
export function parseFigureChecks(message: string | null): Map<number, string[]> {
  const out = new Map<number, string[]>();
  if (!message) return out;
  for (const line of message.split('\n')) {
    const m = /^Figures to check in story (\d+): (.+)$/.exec(line.trim());
    if (!m) continue;
    const figures = m[2]!.split(';').map((f) => f.trim()).filter(Boolean);
    if (figures.length) out.set(Number(m[1]), figures);
  }
  return out;
}

export interface IssueSection {
  heading: string;
  markdown: string;
  /** The scorecard line when this section is one of the stories. */
  story: ScorecardLine | null;
}

/** The draft cut at its `## ` headings, each story matched to its scorecard
 *  line by title. `lead` is everything above the first heading (the title and
 *  dateline). */
export function splitIssue(markdown: string | null, scorecard: ScorecardLine[]): { lead: string; sections: IssueSection[] } {
  if (!markdown) return { lead: '', sections: [] };
  const parts = markdown.split(/^(?=## )/m);
  const lead = parts[0]!.startsWith('## ') ? '' : parts.shift()!;
  const byTitle = new Map(scorecard.map((s) => [s.title.trim(), s]));
  const sections = parts.map((part) => {
    const newline = part.indexOf('\n');
    const heading = (newline === -1 ? part : part.slice(0, newline)).replace(/^## /, '').trim();
    return { heading, markdown: part.trim(), story: byTitle.get(heading) ?? null };
  });
  return { lead: lead.trim(), sections };
}

// ── Editing at the final review ──────────────────────────────────────────────
// What the director can edit by hand, as the agents assembled it: a story's
// heading and body (its Further reading line is added back by the agents), the
// intro and the outro. Issues assembled before 28 Dec 2026 head the intro
// "From the team"; later ones put it straight under the title.

const INTRO_HEADING = /^from the team$/i;
const OUTRO_HEADING = /^that'?s it/i;

export type EditablePart = 'intro' | 'outro' | 'story';

/** Which part a section is, for its Edit button. */
export function sectionPart(section: IssueSection): EditablePart | null {
  if (section.story) return 'story';
  if (INTRO_HEADING.test(section.heading)) return 'intro';
  if (OUTRO_HEADING.test(section.heading)) return 'outro';
  return null;
}

function bodyLines(markdown: string): string[] {
  const newline = markdown.indexOf('\n');
  return (newline === -1 ? '' : markdown.slice(newline + 1)).split('\n');
}

const isRule = (l: string) => /^-{3,}$/.test(l.trim());
const isItalicLine = (l: string) => /^\*[^*].*\*$/.test(l.trim());

/** A section's own text to edit: the body under its heading, without links, rules or footer. */
export function editableBody(section: IssueSection): string {
  const part = sectionPart(section);
  return bodyLines(section.markdown)
    .filter((l) => !isRule(l))
    .filter((l) => !(part === 'story' && /^further reading:/i.test(l.trim())))
    .filter((l) => !(part === 'outro' && isItalicLine(l)))
    .join('\n')
    .trim();
}

/** The intro when it sits in the lead with no heading, or '' when there is none. */
export function leadIntro(lead: string): string {
  return lead
    .split('\n')
    .filter((l) => !/^#\s/.test(l.trim()) && !isItalicLine(l) && !isRule(l))
    .join('\n')
    .trim();
}

/** The gate message without the Signal reply instructions, for runs whose
 *  shortlist wasn't saved in its own fields. */
export function readableGateMessage(message: string | null): string {
  if (!message) return '';
  return message
    .split('\n')
    .filter(
      (line) =>
        !/^Reply\b|^Full draft attached|^• "|^\(e\.g\. "|reply to approve/i.test(line.trim()),
    )
    .join('\n')
    .trim();
}

/** The fields of a run that say where it stands and whether it can be discarded. */
export interface RunStanding {
  status: string;
  mailjet_draft_id?: string | null;
  mailjet_scheduled_for?: string | null;
  mailjet_sent_at?: string | null;
}

/** A few words on where an issue stands, for the list of open issues. */
export function issueStage(run: RunStanding): string {
  switch (run.status) {
    case 'running':
      return 'Working';
    case 'suspended_gate1':
      return 'Pick stories';
    case 'suspended_gate2':
      return 'Final review';
    case 'suspended_hold':
      return 'On hold';
    case 'failed':
      return 'Failed';
    case 'no_stories':
      return 'No stories';
    case 'completed':
      if (run.mailjet_sent_at) return 'Sent';
      if (run.mailjet_scheduled_for) return 'Scheduled';
      return run.mailjet_draft_id ? 'In Mailjet' : 'Not in Mailjet';
    default:
      return run.status;
  }
}

/**
 * Whether HQ offers Discard, and if not, why. A run mid-step can't be stopped,
 * and a sent or scheduled issue is already on its way to subscribers.
 */
export function discardBlock(run: RunStanding): string | null {
  if (run.status === 'running') return "It's still working. Discard it once it stops at a review step.";
  if (run.status === 'completed') {
    if (run.mailjet_sent_at) return 'It has already been sent.';
    if (run.mailjet_scheduled_for) return 'It is scheduled. Cancel the schedule first.';
    return null;
  }
  if (['suspended_gate1', 'suspended_gate2', 'suspended_hold', 'failed', 'no_stories'].includes(run.status)) return null;
  return "This issue can't be discarded.";
}

/** Statuses that also move to 'cancelled' when discarded, so the run can't be resumed. */
export const DISCARD_CANCELS = ['suspended_gate1', 'suspended_gate2', 'suspended_hold'];
