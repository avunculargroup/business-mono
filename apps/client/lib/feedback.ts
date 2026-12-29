import {
  CLIENT_FEEDBACK,
  type ClientBriefSection,
  type ClientFeedback,
  type ClientSectionReason,
} from '@platform/data';

/**
 * Feedback from taps: what the choices say, how often Minute asks, and the
 * check a server action runs on what the browser sends.
 *
 * Pure apart from `loadPromptState` and `savePromptState`, which touch
 * localStorage and nothing else.
 *
 * How often Minute asks is decided on the device, from what this browser has
 * shown and been answered. The server keeps no record of it, so the app needs
 * no read of `client_feedback` and a subscriber's own answers never come back
 * to them. A second device asks on its own schedule; that is the cost, and it
 * is a small one.
 *
 * The rules, as put to Chris on 29 Dec 2026:
 * - at most one question per Brief: a quiet line under one section, or one
 *   question at the end of the Brief, and the two take turns;
 * - a Brief that has been answered is not asked about again;
 * - after an answer, or three Briefs shown with a question and no answer,
 *   Minute stops asking for seven days;
 * - nothing louder: no pop-ups, badges or reminder emails.
 */

// ------------------------------------------------------------
// What the choices say
// ------------------------------------------------------------

export const SECTION_LABELS: Record<ClientBriefSection, string> = {
  news: 'In the news',
  report: 'Report',
  findings: 'Findings',
  changes: 'What changed',
  indicators: 'Indicators',
};

export const REASON_LABELS: Record<ClientSectionReason, string> = {
  hard_to_follow: 'Hard to follow',
  out_of_date: 'Out of date',
  figure_looks_wrong: 'A figure looks wrong',
  link_broken: 'A link is broken',
  too_long: 'Too long',
  missing_something: 'Missing something',
};

export const BRIEF_RATING_LABELS: Record<(typeof CLIENT_FEEDBACK.briefRatings)[number], string> = {
  useful: 'Useful',
  mixed: 'Mixed',
  not_for_me: 'Not for me',
};

export const PROBLEM_LABELS: Record<(typeof CLIENT_FEEDBACK.problems)[number], string> = {
  page_wont_load: 'A page won’t load',
  signing_in: 'Signing in',
  export_or_print: 'Export or print',
  figure_looks_wrong: 'A figure looks wrong',
};

export const IDEA_LABELS: Record<(typeof CLIENT_FEEDBACK.ideas)[number], string> = {
  more_library: 'More Library entries',
  more_law: 'More law and rulings',
  another_template: 'Another Prepare template',
};

// ------------------------------------------------------------
// How often Minute asks
// ------------------------------------------------------------

const DAY_MS = 24 * 60 * 60 * 1000;
export const PAUSE_DAYS = 7;
export const IGNORED_BEFORE_PAUSE = 3;
const REMEMBERED = 30;

export type PromptDecision =
  | { kind: 'none' }
  | { kind: 'section'; section: ClientBriefSection }
  | { kind: 'brief' };

export interface PromptState {
  /** ISO time before which Minute asks nothing. */
  pausedUntil: string | null;
  /** The Brief a question was last shown on, and which question. */
  current: { briefId: string; decision: PromptDecision } | null;
  /** The kind of question shown last, so the two take turns. */
  lastKind: 'section' | 'brief' | null;
  /** Briefs shown with a question since the last answer, unanswered. */
  ignored: string[];
  /** Briefs answered, newest last. Never asked about again. */
  answered: string[];
}

export const EMPTY_STATE: PromptState = {
  pausedUntil: null,
  current: null,
  lastKind: null,
  ignored: [],
  answered: [],
};

/**
 * Which question, if any, this Brief shows, and the state to keep after
 * showing it.
 *
 * `sections` is the Brief's sections as rendered, in order. The same Brief
 * gets the same answer however often it is opened on the day.
 */
export function nextPrompt(
  state: PromptState,
  briefId: string,
  sections: readonly ClientBriefSection[],
  now: Date,
): { decision: PromptDecision; state: PromptState } {
  const none = { kind: 'none' } as const;
  if (state.answered.includes(briefId)) return { decision: none, state };
  if (state.current?.briefId === briefId) return { decision: state.current.decision, state };

  // Three Briefs went by with a question and no answer: a week off, starting
  // from this one.
  let settled = state;
  if (state.ignored.length >= IGNORED_BEFORE_PAUSE) {
    settled = {
      ...state,
      ignored: [],
      pausedUntil: new Date(now.getTime() + PAUSE_DAYS * DAY_MS).toISOString(),
    };
  }
  if (settled.pausedUntil && new Date(settled.pausedUntil).getTime() > now.getTime()) {
    return { decision: none, state: settled };
  }

  // The quiet line comes first, then the two take turns. A section is picked
  // from the date, so a different one comes up from day to day.
  const day = Math.floor(now.getTime() / DAY_MS);
  const decision: PromptDecision =
    settled.lastKind === 'section' || sections.length === 0
      ? { kind: 'brief' }
      : { kind: 'section', section: sections[day % sections.length]! };

  return {
    decision,
    state: {
      ...settled,
      current: { briefId, decision },
      lastKind: decision.kind,
      ignored: [...settled.ignored, briefId].slice(-REMEMBERED),
    },
  };
}

/** Record an answer: nothing more on this Brief, and a week's pause. */
export function markAnswered(state: PromptState, briefId: string, now: Date): PromptState {
  return {
    ...state,
    pausedUntil: new Date(now.getTime() + PAUSE_DAYS * DAY_MS).toISOString(),
    ignored: [],
    answered: [...state.answered.filter((id) => id !== briefId), briefId].slice(-REMEMBERED),
  };
}

const STORAGE_KEY = 'minute.feedback.v1';

export function loadPromptState(): PromptState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_STATE;
    const parsed = JSON.parse(raw) as Partial<PromptState>;
    return {
      pausedUntil: typeof parsed.pausedUntil === 'string' ? parsed.pausedUntil : null,
      current: parsed.current ?? null,
      lastKind: parsed.lastKind === 'section' || parsed.lastKind === 'brief' ? parsed.lastKind : null,
      ignored: Array.isArray(parsed.ignored) ? parsed.ignored.filter((x) => typeof x === 'string') : [],
      answered: Array.isArray(parsed.answered) ? parsed.answered.filter((x) => typeof x === 'string') : [],
    };
  } catch {
    return EMPTY_STATE;
  }
}

export function savePromptState(state: PromptState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Private browsing or storage full: Minute asks a little more often.
  }
}

// ------------------------------------------------------------
// What the browser may send
// ------------------------------------------------------------

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function member<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (list as readonly string[]).includes(value);
}

function members<T extends string>(list: readonly T[], value: unknown): T[] | null {
  if (!Array.isArray(value) || value.length > list.length) return null;
  if (!value.every((one) => member(list, one))) return null;
  return [...new Set(value as T[])];
}

/**
 * Rebuild a feedback tap from what the browser sent, keeping only known
 * fields with known values. Anything else is refused, never trimmed to fit:
 * a request that carries more than a tap is not a tap.
 */
export function parseFeedback(input: unknown): ClientFeedback | null {
  if (typeof input !== 'object' || input === null) return null;
  const raw = input as Record<string, unknown>;
  const keys = Object.keys(raw).sort().join(',');

  switch (raw.kind) {
    case 'section': {
      if (keys !== 'briefId,kind,rating,reasons,section') return null;
      if (typeof raw.briefId !== 'string' || !UUID.test(raw.briefId)) return null;
      if (!member(CLIENT_FEEDBACK.briefSections, raw.section)) return null;
      if (!member(CLIENT_FEEDBACK.sectionRatings, raw.rating)) return null;
      const reasons = members(CLIENT_FEEDBACK.sectionReasons, raw.reasons);
      if (!reasons) return null;
      return { kind: 'section', briefId: raw.briefId, section: raw.section, rating: raw.rating, reasons };
    }
    case 'brief': {
      if (keys !== 'briefId,kind,rating,sections') return null;
      if (typeof raw.briefId !== 'string' || !UUID.test(raw.briefId)) return null;
      if (!member(CLIENT_FEEDBACK.briefRatings, raw.rating)) return null;
      const sections = members(CLIENT_FEEDBACK.briefSections, raw.sections);
      if (!sections) return null;
      return { kind: 'brief', briefId: raw.briefId, rating: raw.rating, sections };
    }
    case 'problem':
      if (keys !== 'kind,topic' || !member(CLIENT_FEEDBACK.problems, raw.topic)) return null;
      return { kind: 'problem', topic: raw.topic };
    case 'idea':
      if (keys !== 'kind,topic' || !member(CLIENT_FEEDBACK.ideas, raw.topic)) return null;
      return { kind: 'idea', topic: raw.topic };
    default:
      return null;
  }
}
