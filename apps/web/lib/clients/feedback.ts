import { CLIENT_FEEDBACK } from '@platform/data';

/**
 * Minute feedback as HQ reads it: what each tap says in words, and the four
 * figures at the top of the inbox. Pure, so the page test and this file's own
 * test need no database.
 *
 * The labels are typed against `CLIENT_FEEDBACK`, so a choice Minute adds
 * without a label here fails typecheck.
 */

export const FEEDBACK_STATUSES = ['new', 'looked_at', 'fixed', 'logged'] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

export const STATUS_LABELS: Record<FeedbackStatus, string> = {
  new: 'New',
  looked_at: 'Looked at',
  fixed: 'Fixed',
  logged: 'Logged for review',
};

export const KIND_LABELS = {
  section: 'Section',
  brief: 'Brief',
  problem: 'Problem',
  idea: 'Idea',
} as const;
export type FeedbackKind = keyof typeof KIND_LABELS;

const SECTION: Record<(typeof CLIENT_FEEDBACK.briefSections)[number], string> = {
  news: 'In the news',
  report: 'Report',
  findings: 'Findings',
  changes: 'What changed',
  indicators: 'Indicators',
};

const REASON: Record<(typeof CLIENT_FEEDBACK.sectionReasons)[number], string> = {
  hard_to_follow: 'Hard to follow',
  out_of_date: 'Out of date',
  figure_looks_wrong: 'A figure looks wrong',
  link_broken: 'A link is broken',
  too_long: 'Too long',
  missing_something: 'Missing something',
};

const RATING: Record<
  (typeof CLIENT_FEEDBACK.sectionRatings)[number] | (typeof CLIENT_FEEDBACK.briefRatings)[number],
  string
> = {
  useful: 'Useful',
  not_quite: 'Not quite',
  mixed: 'Mixed',
  not_for_me: 'Not for me',
};

const PROBLEM: Record<(typeof CLIENT_FEEDBACK.problems)[number], string> = {
  page_wont_load: 'A page won’t load',
  signing_in: 'Signing in',
  export_or_print: 'Export or print',
  figure_looks_wrong: 'A figure looks wrong',
};

const IDEA: Record<(typeof CLIENT_FEEDBACK.ideas)[number], string> = {
  more_library: 'More Library entries',
  more_law: 'More law and rulings',
  another_template: 'Another Prepare template',
};

export interface FeedbackRow {
  id: string;
  kind: string;
  topic: string;
  rating: string | null;
  reasons: string[];
  brief_id: string | null;
  status: string;
  created_at: string;
  account_id: string;
}

const label = (map: Record<string, string>, key: string | null) =>
  key === null ? '' : (map[key] ?? key);

/** Where the tap was and what was picked, in words. */
export function describeFeedback(row: FeedbackRow, briefDate: string | null): { where: string; what: string } {
  const brief = briefDate ? `Brief ${briefDate}` : 'Brief';

  switch (row.kind) {
    case 'section': {
      const reasons = row.reasons.map((one) => label(REASON, one)).join(', ');
      return {
        where: `${brief}, ${label(SECTION, row.topic)}`,
        what: reasons ? `${label(RATING, row.rating)}: ${reasons}` : label(RATING, row.rating),
      };
    }
    case 'brief': {
      const sections = row.reasons.map((one) => label(SECTION, one)).join(', ');
      return {
        where: brief,
        what: sections ? `${label(RATING, row.rating)}: ${sections}` : label(RATING, row.rating),
      };
    }
    case 'problem':
      return { where: 'Help and feedback', what: label(PROBLEM, row.topic) };
    case 'idea':
      return { where: 'Help and feedback', what: label(IDEA, row.topic) };
    default:
      return { where: row.kind, what: row.topic };
  }
}

/** The four figures over the inbox. `useful` is null when nothing was rated. */
export function feedbackStats(rows: FeedbackRow[], now: Date) {
  const weekAgo = now.getTime() - 7 * 24 * 60 * 60 * 1000;
  const rated = rows.filter((row) => row.kind === 'section' || row.kind === 'brief');
  const useful = rated.filter((row) => row.rating === 'useful').length;

  return {
    newThisWeek: rows.filter((row) => row.status === 'new' && new Date(row.created_at).getTime() >= weekAgo).length,
    usefulShare: rated.length === 0 ? null : Math.round((useful / rated.length) * 100),
    openProblems: rows.filter((row) => row.kind === 'problem' && (row.status === 'new' || row.status === 'looked_at')).length,
    ideasLogged: rows.filter((row) => row.kind === 'idea').length,
  };
}
