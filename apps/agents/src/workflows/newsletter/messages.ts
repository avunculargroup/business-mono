import type { GateShortlist, StoryShortlist, ReviewedStory, StoryCandidate, TimeRange } from './schemas.js';
import { hasOverallScore } from './storySelection.js';

// Pure builders for the Signal messages Simon sends at each newsletter gate.
// Side-effect free so wording is unit-testable. The run-result handler sends
// the returned strings.

const TIME_RANGE_LABEL: Record<TimeRange, string> = {
  week: 'week',
  fortnight: 'fortnight',
  month: 'month',
};

// Adjective form for edition/title descriptors ("Weekly edition") as opposed to
// the noun form above used in "the past week" phrasing.
const EDITION_LABEL: Record<TimeRange, string> = {
  week: 'Weekly',
  fortnight: 'Fortnightly',
  month: 'Monthly',
};

export function editionLabel(timeRange: TimeRange): string {
  return EDITION_LABEL[timeRange];
}

const LETTERS = 'ABCDEFGHIJ';

// The lines that tell the director how to answer on Signal. Kept as constants
// so the emailed copy of a gate message (toEmailText) can swap them for
// instructions that make sense in an inbox, where the answer is given in HQ.
const GATE1_INTRO_SIGNAL = 'Here are my top picks — reply to approve, swap, or adjust:';
const GATE1_REPLY_SIGNAL = [
  'Reply "go" to approve, or tell me what to change.',
  '(e.g. "swap 3 for B" or "drop story 2, add more on regulation")',
];
const GATE2_REPLY_SIGNAL = [
  'Full draft attached. Reply:',
  '• "publish" to approve and save as draft in the content pipeline',
  '• "revise [story number]: [instruction]" to request a change',
  '• "hold" to pause without discarding',
];

export function buildGate1Message(args: {
  candidates: StoryCandidate[];
  recommendedIds: string[];
  timeRange: TimeRange;
}): string {
  const { candidates, recommendedIds, timeRange } = args;
  const recommended = candidates.filter((c) => recommendedIds.includes(c.story_id));
  const also = candidates.filter((c) => !recommendedIds.includes(c.story_id));

  const lines: string[] = [
    'Newsletter draft — story selection',
    '',
    `I've found ${candidates.length} candidate stories from the past ${TIME_RANGE_LABEL[timeRange]}.`,
    GATE1_INTRO_SIGNAL,
    '',
    `✓ RECOMMENDED (${recommended.length} stories):`,
    '',
  ];

  recommended.forEach((c, i) => {
    lines.push(`${i + 1}. ${c.working_title}`);
    lines.push(`   ${c.angle}`);
    lines.push(
      `   Data: ${c.data_completeness}/10 | Research needed: ${c.needs_research ? 'yes' : 'no'}`,
    );
    lines.push('');
  });

  if (also.length > 0) {
    lines.push('ALSO AVAILABLE:');
    also.forEach((c, i) => {
      lines.push(`${LETTERS[i] ?? '?'}. ${c.working_title} — ${c.angle}`);
    });
    lines.push('');
  }

  lines.push(...GATE1_REPLY_SIGNAL);
  return lines.join('\n');
}

/** What HQ shows while Rex looks for outside sources to back up the stories
 *  that came in short on evidence. */
export function researchProgressLabel(storyCount: number): string {
  return `Rex is finding more sources for ${storyCount} ${storyCount === 1 ? 'story' : 'stories'}…`;
}

/** The gate-1 shortlist in the fields HQ's review pane reads, without Rex's
 *  working notes (key points, sources, rationale). */
export function gateShortlist(shortlist: StoryShortlist): GateShortlist {
  return {
    recommended: shortlist.recommended,
    candidates: shortlist.candidates.map((c) => ({
      story_id: c.story_id,
      working_title: c.working_title,
      angle: c.angle,
      data_completeness: c.data_completeness,
      needs_research: c.needs_research,
    })),
  };
}

/**
 * Sent when a run finds no stories worth running. There's nothing to approve,
 * so this isn't a gate prompt — it's a diagnostic that explains *why* it was
 * empty and what the director can do about it.
 */
export function buildNoStoriesMessage(args: { timeRange: TimeRange; poolSize: number }): string {
  const { timeRange, poolSize } = args;
  const label = TIME_RANGE_LABEL[timeRange];

  const diagnosis =
    poolSize === 0
      ? `I found nothing from the past ${label} relevant enough to build a newsletter from — no news or internal content in that window cleared the relevance bar.`
      : `I pulled ${poolSize} candidate item${poolSize === 1 ? '' : 's'} from the past ${label}, but none could be shaped into a story worth running.`;

  return [
    'Newsletter — no stories to run',
    '',
    diagnosis,
    '',
    "No approval needed — there's nothing to publish. A few things that might help:",
    '• Widen the window — ask for a "month" edition instead.',
    '• Check the news pipeline is ingesting (Researcher / news sources).',
    '• Add internal content the newsletter can draw on.',
  ].join('\n');
}

/** Opens each line of figures to check; HQ reads these lines (lib/content/newsletterReview.ts). */
export const FIGURES_TO_CHECK = 'Figures to check in story';

export function buildGate2Message(args: {
  stories: ReviewedStory[];
  totalWordCount: number;
  timeRange: TimeRange;
  overLengthIds: string[];
  held?: boolean;
}): string {
  const { stories, totalWordCount, timeRange, overLengthIds, held } = args;
  const lines: string[] = [
    held ? 'Newsletter on hold — still ready when you are' : 'Newsletter ready for review',
    '',
    `${stories.length} stories | ~${totalWordCount} words | ${EDITION_LABEL[timeRange]} edition`,
    '',
    'Editorial scorecard:',
  ];

  stories.forEach((s, i) => {
    const missing = !s.body.trim();
    const flag = missing || overLengthIds.includes(s.story_id) || !s.review.passes_gate ? ' ⚠️' : '';
    const score = missing
      ? 'draft missing'
      : hasOverallScore(s.review)
        ? `${s.review.overall_score}/10`
        : 'review unavailable';
    lines.push(`Story ${i + 1} "${s.title}" — ${score}${flag}`);
  });

  // Figures no source behind the story gives, for the director to check.
  const checks = stories
    .map((s, i) => (s.unchecked_figures?.length ? `${FIGURES_TO_CHECK} ${i + 1}: ${s.unchecked_figures.join('; ')}` : null))
    .filter((l): l is string => l !== null);
  if (checks.length) lines.push('', ...checks);

  lines.push('');
  lines.push(...GATE2_REPLY_SIGNAL);
  return lines.join('\n');
}

export function buildConfirmationMessage(args: {
  title: string;
  storyCount: number;
  totalWordCount: number;
  hqUrl: string;
  contentItemId: string;
}): string {
  const { title, storyCount, totalWordCount, hqUrl, contentItemId } = args;
  return [
    'Newsletter saved to content pipeline.',
    '',
    `"${title}" — ${storyCount} stories, ${totalWordCount} words`,
    'Status: Approved draft — ready to schedule',
    '',
    `View or schedule it in the platform: ${hqUrl}/content/${contentItemId}`,
  ].join('\n');
}

/**
 * The emailed copy of a gate message. Signal's "reply go" instructions are
 * replaced with the ones that hold in an inbox: the decision is made in HQ,
 * from the button under the message. Anything else passes through unchanged.
 */
export function toEmailText(message: string): string {
  const lines = message.split('\n');
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] === GATE1_INTRO_SIGNAL) {
      out.push('Here are my top picks:');
      continue;
    }
    if (lines[i] === GATE1_REPLY_SIGNAL[0] && lines[i + 1] === GATE1_REPLY_SIGNAL[1]) {
      out.push('Approve them, or ask for a swap, in HQ.');
      i += GATE1_REPLY_SIGNAL.length - 1;
      continue;
    }
    if (lines[i] === GATE2_REPLY_SIGNAL[0]) {
      out.push('The full draft is below. In HQ you can publish it, ask for a story to be revised, or hold it.');
      i += GATE2_REPLY_SIGNAL.length - 1;
      continue;
    }
    out.push(lines[i] as string);
  }
  return out.join('\n');
}
