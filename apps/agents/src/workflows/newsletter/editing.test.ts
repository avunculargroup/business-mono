import { describe, it, expect } from 'vitest';
import { applyIssueEdit, MAX_EDIT_CHARS, type IssueParts } from './editing.js';

const parts: IssueParts = {
  introOutro: { intro: 'A quiet week.', outro: 'Until Tuesday.' },
  reviewed: [
    { story_id: 's1', title: 'Custody gets rules', body: 'Old body one.', word_count: 3, review: {} as never },
    { story_id: 's2', title: 'ETF flows turn', body: 'Old body two.', word_count: 3, review: {} as never },
  ],
};

describe('applyIssueEdit', () => {
  it("replaces a story's heading and body as written, and recounts its words", () => {
    const out = applyIssueEdit(parts, {
      decision: 'edit',
      part: 'story',
      storyNumber: 2,
      title: '## Money flows back in',
      body: 'Funds took in money again.\r\n\r\nThree weeks of outflows ended.',
    });
    expect(out!.reviewed[1]).toMatchObject({
      story_id: 's2',
      title: 'Money flows back in',
      body: 'Funds took in money again.\n\nThree weeks of outflows ended.',
      word_count: 10,
    });
    expect(out!.reviewed[0]).toBe(parts.reviewed[0]);
  });

  it("keeps flagging only the figures the director's text still has", () => {
    const flagged = { ...parts, reviewed: [{ ...parts.reviewed[0]!, unchecked_figures: ['US$45,000', '4.00–4.25%'] }, parts.reviewed[1]!] };
    const out = applyIssueEdit(flagged, { decision: 'edit', part: 'story', storyNumber: 1, body: 'Rates rose to 4.00–4.25%.' });
    expect(out!.reviewed[0]!.unchecked_figures).toEqual(['4.00–4.25%']);
    const clean = applyIssueEdit(flagged, { decision: 'edit', part: 'story', storyNumber: 1, body: 'Rates rose.' });
    expect(clean!.reviewed[0]).not.toHaveProperty('unchecked_figures');
  });

  it('keeps the heading when the edit leaves it blank', () => {
    const out = applyIssueEdit(parts, { decision: 'edit', part: 'story', storyNumber: 1, title: '  ', body: 'New.' });
    expect(out!.reviewed[0]!.title).toBe('Custody gets rules');
  });

  it('replaces the intro or the outro', () => {
    expect(applyIssueEdit(parts, { decision: 'edit', part: 'intro', body: 'Busy week.' })!.introOutro).toEqual({
      intro: 'Busy week.',
      outro: 'Until Tuesday.',
    });
    expect(applyIssueEdit(parts, { decision: 'edit', part: 'outro', body: 'See you.' })!.introOutro.outro).toBe('See you.');
  });

  it("refuses an edit that doesn't fit: no story, empty or too long", () => {
    expect(applyIssueEdit(parts, { decision: 'edit', part: 'story', storyNumber: 3, body: 'x' })).toBeNull();
    expect(applyIssueEdit(parts, { decision: 'edit', part: 'intro', body: '   ' })).toBeNull();
    expect(applyIssueEdit(parts, { decision: 'edit', part: 'outro', body: 'x'.repeat(MAX_EDIT_CHARS + 1) })).toBeNull();
    expect(applyIssueEdit(parts, { decision: 'publish' })).toBeNull();
  });
});
