import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CLIENT_FEEDBACK, type ClientBriefSection } from '@platform/data';
import {
  EMPTY_STATE,
  IGNORED_BEFORE_PAUSE,
  PAUSE_DAYS,
  markAnswered,
  nextPrompt,
  parseFeedback,
  type PromptState,
} from './feedback';

const MIGRATION = fileURLToPath(
  new URL('../../../supabase/migrations/20261229150000_client_feedback.sql', import.meta.url),
);

const SECTIONS: ClientBriefSection[] = ['news', 'report', 'findings', 'indicators'];
const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2027-01-20T21:00:00Z');
const later = (days: number) => new Date(NOW.getTime() + days * DAY);
const brief = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Show one Brief after another, each a day apart, without answering. */
function showDays(state: PromptState, count: number, from = 0) {
  const decisions = [];
  let current = state;
  for (let i = 0; i < count; i += 1) {
    const next = nextPrompt(current, brief(from + i), SECTIONS, later(from + i));
    decisions.push(next.decision);
    current = next.state;
  }
  return { decisions, state: current };
}

describe('how often the Brief asks', () => {
  it('starts with the quiet line under one section, then asks at the end', () => {
    const { decisions } = showDays(EMPTY_STATE, 2);

    expect(decisions[0]).toMatchObject({ kind: 'section' });
    expect(SECTIONS).toContain((decisions[0] as { section: ClientBriefSection }).section);
    expect(decisions[1]).toEqual({ kind: 'brief' });
  });

  it('asks one question per Brief, the same one every time the Brief is opened', () => {
    const first = nextPrompt(EMPTY_STATE, brief(1), SECTIONS, NOW);
    const again = nextPrompt(first.state, brief(1), SECTIONS, new Date(NOW.getTime() + 3_600_000));

    expect(again.decision).toEqual(first.decision);
    expect(again.state).toBe(first.state);
  });

  it('never asks about a Brief already answered', () => {
    const shown = nextPrompt(EMPTY_STATE, brief(1), SECTIONS, NOW);
    const answered = markAnswered(shown.state, brief(1), NOW);

    expect(nextPrompt(answered, brief(1), SECTIONS, later(30)).decision).toEqual({ kind: 'none' });
  });

  it('stops asking for a week after an answer', () => {
    const shown = nextPrompt(EMPTY_STATE, brief(1), SECTIONS, NOW);
    const answered = markAnswered(shown.state, brief(1), NOW);

    expect(nextPrompt(answered, brief(2), SECTIONS, later(PAUSE_DAYS - 1)).decision).toEqual({
      kind: 'none',
    });
    expect(nextPrompt(answered, brief(3), SECTIONS, later(PAUSE_DAYS + 1)).decision).not.toEqual({
      kind: 'none',
    });
  });

  it('stops asking for a week after three Briefs go by unanswered', () => {
    const { decisions, state } = showDays(EMPTY_STATE, IGNORED_BEFORE_PAUSE + 1);

    expect(decisions.slice(0, IGNORED_BEFORE_PAUSE).every((one) => one.kind !== 'none')).toBe(true);
    expect(decisions[IGNORED_BEFORE_PAUSE]).toEqual({ kind: 'none' });

    const resumes = nextPrompt(state, brief(99), SECTIONS, later(IGNORED_BEFORE_PAUSE + PAUSE_DAYS + 1));
    expect(resumes.decision).not.toEqual({ kind: 'none' });
  });

  it('asks at the end when the Brief has no sections to ask under', () => {
    expect(nextPrompt(EMPTY_STATE, brief(1), [], NOW).decision).toEqual({ kind: 'brief' });
  });
});

describe('what the browser may send', () => {
  const briefId = brief(7);

  it('accepts each kind of tap', () => {
    expect(
      parseFeedback({ kind: 'section', briefId, section: 'findings', rating: 'not_quite', reasons: ['too_long'] }),
    ).toEqual({ kind: 'section', briefId, section: 'findings', rating: 'not_quite', reasons: ['too_long'] });
    expect(parseFeedback({ kind: 'brief', briefId, rating: 'mixed', sections: ['report'] })).not.toBeNull();
    expect(parseFeedback({ kind: 'problem', topic: 'signing_in' })).not.toBeNull();
    expect(parseFeedback({ kind: 'idea', topic: 'more_law' })).not.toBeNull();
  });

  it.each([
    ['an extra field', { kind: 'problem', topic: 'signing_in', note: 'my fund holds 5%' }],
    ['a reason outside the list', { kind: 'section', briefId, section: 'report', rating: 'useful', reasons: ['my balance'] }],
    ['a topic outside the list', { kind: 'idea', topic: 'something else entirely' }],
    ['a Brief id that is not an id', { kind: 'brief', briefId: 'hello', rating: 'useful', sections: [] }],
    ['a rating from the other kind', { kind: 'section', briefId, section: 'report', rating: 'mixed', reasons: [] }],
    ['no kind', { topic: 'signing_in' }],
    ['a string', 'Useful'],
  ])('refuses %s', (_label, input) => {
    expect(parseFeedback(input)).toBeNull();
  });
});

describe('the feedback lists and the table', () => {
  const sql = readFileSync(MIGRATION, 'utf8');

  // The CHECK in the migration is the enforcement and CLIENT_FEEDBACK is what
  // the app offers. A value in one and not the other is a tap that fails, or a
  // value nobody can send.
  it.each(Object.entries(CLIENT_FEEDBACK))('lists every %s value in the CHECK', (_name, values) => {
    for (const value of values) {
      expect(sql, value).toContain(`'${value}'`);
    }
  });

  it('gives the table no column a sentence could land in', () => {
    const table = sql.slice(sql.indexOf('CREATE TABLE client_feedback'), sql.indexOf('CONSTRAINT client_feedback_shape'));
    const textColumns = [...table.matchAll(/^\s+(\w+)\s+TEXT(\[\])?/gm)].map((match) => match[1]);

    expect(textColumns.sort()).toEqual(['kind', 'rating', 'reasons', 'status', 'topic']);
    for (const column of ['topic', 'rating', 'reasons']) {
      expect(sql.slice(sql.indexOf('CONSTRAINT client_feedback_shape')), column).toContain(column);
    }
  });
});
