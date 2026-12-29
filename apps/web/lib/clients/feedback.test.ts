import { describe, expect, it } from 'vitest';
import { describeFeedback, feedbackStats, type FeedbackRow } from './feedback';

const row = (over: Partial<FeedbackRow>): FeedbackRow => ({
  id: 'f1',
  kind: 'section',
  topic: 'findings',
  rating: 'useful',
  reasons: [],
  brief_id: 'b1',
  status: 'new',
  created_at: '2027-01-20T00:00:00Z',
  account_id: 'a1',
  ...over,
});

describe('describeFeedback', () => {
  it('names the Brief and section, and the reasons picked', () => {
    expect(
      describeFeedback(row({ rating: 'not_quite', reasons: ['hard_to_follow', 'too_long'] }), '2027-01-20'),
    ).toEqual({ where: 'Brief 2027-01-20, Findings', what: 'Not quite: Hard to follow, Too long' });
  });

  it('lists the sections picked on an end-of-Brief answer', () => {
    expect(
      describeFeedback(row({ kind: 'brief', topic: 'brief', rating: 'mixed', reasons: ['report'] }), null),
    ).toEqual({ where: 'Brief', what: 'Mixed: Report' });
  });

  it('says a problem or idea came from Help and feedback', () => {
    expect(describeFeedback(row({ kind: 'problem', topic: 'signing_in', rating: null, brief_id: null }), null)).toEqual({
      where: 'Help and feedback',
      what: 'Signing in',
    });
    expect(describeFeedback(row({ kind: 'idea', topic: 'more_law', rating: null, brief_id: null }), null).what).toBe(
      'More law and rulings',
    );
  });
});

describe('feedbackStats', () => {
  const now = new Date('2027-01-21T00:00:00Z');

  it('counts new this week, the useful share, open problems and ideas', () => {
    const stats = feedbackStats(
      [
        row({}),
        row({ id: 'f2', rating: 'not_quite' }),
        row({ id: 'f3', kind: 'problem', topic: 'signing_in', rating: null, status: 'looked_at' }),
        row({ id: 'f4', kind: 'problem', topic: 'export_or_print', rating: null, status: 'fixed' }),
        row({ id: 'f5', kind: 'idea', topic: 'more_law', rating: null, created_at: '2027-01-01T00:00:00Z' }),
      ],
      now,
    );

    expect(stats).toEqual({ newThisWeek: 2, usefulShare: 50, openProblems: 1, ideasLogged: 1 });
  });

  it('gives no useful share before anything is rated', () => {
    expect(feedbackStats([], now).usefulShare).toBeNull();
  });
});
