import { describe, it, expect } from 'vitest';
import { discardBlock, issueStage, parseScorecard, readShortlist, readableGateMessage, splitIssue, stepOf, parseFigureChecks } from './newsletterReview';

const gate2Message = [
  'Newsletter ready for review',
  '',
  '2 stories | ~686 words | Weekly edition',
  '',
  'Editorial scorecard:',
  'Story 1 "Draft licensing bill" — review unavailable ⚠️',
  'Story 2 "Custody becomes a regulated choice" — 9/10',
  'Story 3 "Quantum wallets" — draft missing ⚠️',
  '',
  'Full draft attached. Reply:',
  '• "publish" to approve and save as draft in the content pipeline',
].join('\n');

describe('parseScorecard', () => {
  it('reads each story line with its number, score and flag', () => {
    expect(parseScorecard(gate2Message)).toEqual([
      { number: 1, title: 'Draft licensing bill', score: 'Review unavailable', flagged: true, missing: false },
      { number: 2, title: 'Custody becomes a regulated choice', score: '9/10', flagged: false, missing: false },
      { number: 3, title: 'Quantum wallets', score: 'Draft missing', flagged: true, missing: true },
    ]);
  });

  it('gives nothing for a message without a scorecard', () => {
    expect(parseScorecard(null)).toEqual([]);
    expect(parseScorecard('Newsletter on hold')).toEqual([]);
  });
});

describe('splitIssue', () => {
  const markdown = [
    '# The Treasury Note — 25 December 2026',
    '*25 December 2026 | Bitcoin Treasury Solutions*',
    '',
    '## From the team',
    '',
    'Intro.',
    '',
    '## Draft licensing bill',
    '',
    'Body one.',
    '',
    '## Custody becomes a regulated choice',
    '',
    'Body two.',
  ].join('\n');

  it('cuts the draft at its headings and matches the stories by title', () => {
    const { lead, sections } = splitIssue(markdown, parseScorecard(gate2Message));
    expect(lead).toContain('# The Treasury Note');
    expect(sections.map((s) => [s.heading, s.story?.number ?? null])).toEqual([
      ['From the team', null],
      ['Draft licensing bill', 1],
      ['Custody becomes a regulated choice', 2],
    ]);
    expect(sections[1]!.markdown).toBe('## Draft licensing bill\n\nBody one.');
  });

  it('handles an empty draft', () => {
    expect(splitIssue(null, [])).toEqual({ lead: '', sections: [] });
  });
});

describe('readShortlist', () => {
  const candidate = (id: string, title: string) => ({
    story_id: id,
    working_title: title,
    angle: `${title} angle`,
    data_completeness: 7,
    needs_research: id === 'b',
  });

  it('splits the picks, in their order, from the spares', () => {
    const out = readShortlist({ recommended: ['b', 'a'], candidates: [candidate('a', 'A'), candidate('b', 'B'), candidate('c', 'C')] });
    expect(out?.picks.map((s) => s.id)).toEqual(['b', 'a']);
    expect(out?.picks[0]?.needsResearch).toBe(true);
    expect(out?.spares.map((s) => s.title)).toEqual(['C']);
  });

  it('is null for the column default and for older runs', () => {
    expect(readShortlist([])).toBeNull();
    expect(readShortlist(null)).toBeNull();
    expect(readShortlist({ candidates: [] })).toBeNull();
  });
});

describe('stepOf', () => {
  it('places each status on the four steps', () => {
    expect(stepOf('running', false)).toBe(1);
    expect(stepOf('suspended_gate1', false)).toBe(1);
    expect(stepOf('running', true)).toBe(2);
    expect(stepOf('suspended_gate2', true)).toBe(3);
    expect(stepOf('suspended_hold', true)).toBe(3);
  });
});

describe('readableGateMessage', () => {
  it('drops the Signal reply instructions', () => {
    const out = readableGateMessage(gate2Message);
    expect(out).toContain('Editorial scorecard:');
    expect(out).not.toContain('Reply');
    expect(out).not.toContain('"publish"');
  });
});

describe('issueStage', () => {
  it('names each step in plain words', () => {
    expect(issueStage({ status: 'suspended_gate1' })).toBe('Pick stories');
    expect(issueStage({ status: 'suspended_gate2' })).toBe('Final review');
    expect(issueStage({ status: 'completed', mailjet_draft_id: '1' })).toBe('In Mailjet');
    expect(issueStage({ status: 'completed', mailjet_draft_id: null })).toBe('Not in Mailjet');
    expect(issueStage({ status: 'completed', mailjet_draft_id: '1', mailjet_scheduled_for: '2026-12-28T20:00:00Z' })).toBe('Scheduled');
    expect(issueStage({ status: 'completed', mailjet_draft_id: '1', mailjet_sent_at: '2026-12-28T20:00:00Z' })).toBe('Sent');
  });
});

describe('discardBlock', () => {
  it('lets an issue at a review step, a failed run or an unsent Mailjet draft be discarded', () => {
    expect(discardBlock({ status: 'suspended_gate1' })).toBeNull();
    expect(discardBlock({ status: 'suspended_hold' })).toBeNull();
    expect(discardBlock({ status: 'failed' })).toBeNull();
    expect(discardBlock({ status: 'completed', mailjet_draft_id: '42' })).toBeNull();
    expect(discardBlock({ status: 'completed', mailjet_draft_id: null })).toBeNull();
  });

  it('says why a running, scheduled or sent issue cannot be discarded', () => {
    expect(discardBlock({ status: 'running' })).toMatch(/still working/);
    expect(discardBlock({ status: 'completed', mailjet_draft_id: '42', mailjet_scheduled_for: 'x' })).toMatch(/Cancel the schedule/);
    expect(discardBlock({ status: 'completed', mailjet_draft_id: '42', mailjet_sent_at: 'x' })).toMatch(/already been sent/);
  });
});

describe('parseFigureChecks', () => {
  it("reads each story's figures to check from the gate message", () => {
    const message = [
      'Editorial scorecard:',
      'Story 1 "A" — 8/10',
      'Story 2 "B" — 7/10',
      '',
      'Figures to check in story 2: US$45,000; 4.00–4.25%',
    ].join('\n');
    expect([...parseFigureChecks(message)]).toEqual([[2, ['US$45,000', '4.00–4.25%']]]);
    expect(parseFigureChecks(null).size).toBe(0);
  });
});
