import { describe, it, expect } from 'vitest';
import {
  buildGate1Message,
  buildGate2Message,
  buildConfirmationMessage,
  buildNoStoriesMessage,
  editionLabel,
  gateShortlist,
  researchProgressLabel,
  toEmailText,
} from './messages.js';
import type { StoryCandidate, ReviewedStory } from './schemas.js';

function candidate(id: string, title: string, completeness = 6, needsResearch = false): StoryCandidate {
  return {
    story_id: id,
    working_title: title,
    angle: `Angle for ${title}`,
    key_points: [],
    source_ids: [],
    relevance_score: 8,
    data_completeness: completeness,
    needs_research: needsResearch,
    rex_rationale: '',
  };
}

function reviewed(id: string, title: string, score: number, passes = true): ReviewedStory {
  return {
    story_id: id,
    title,
    body: 'body',
    word_count: 250,
    review: {
      story_id: id,
      scores: {
        voice_match: passes ? 8 : 5,
        audience_fit: 8,
        bitcoin_accuracy: 9,
        clarity: 8,
        evidence_quality: 7,
        length_discipline: 8,
      },
      overall_score: score,
      passes_gate: passes,
      critique: '',
      editor_note: '',
    },
  };
}

describe('researchProgressLabel', () => {
  it('counts the stories in plain words', () => {
    expect(researchProgressLabel(1)).toBe('Rex is finding more sources for 1 story…');
    expect(researchProgressLabel(3)).toBe('Rex is finding more sources for 3 stories…');
  });
});

describe('gateShortlist', () => {
  it('keeps what the review pane shows and drops the working notes', () => {
    const c = candidate('s1', 'Licensing bill', 8, true);
    const out = gateShortlist({ candidates: [c], recommended: ['s1'], rex_editorial_note: 'note' });
    expect(out).toEqual({
      recommended: ['s1'],
      candidates: [
        { story_id: 's1', working_title: 'Licensing bill', angle: c.angle, data_completeness: 8, needs_research: true },
      ],
    });
  });
});

describe('buildGate1Message', () => {
  it('numbers recommended stories and letters the alternates', () => {
    const candidates = [candidate('1', 'A'), candidate('2', 'B'), candidate('3', 'C')];
    const msg = buildGate1Message({
      candidates,
      recommendedIds: ['1', '2'],
      timeRange: 'month',
    });
    expect(msg).toContain('RECOMMENDED (2 stories)');
    expect(msg).toContain('1. A');
    expect(msg).toContain('2. B');
    expect(msg).toContain('ALSO AVAILABLE');
    expect(msg).toContain('A. C — Angle for C');
    expect(msg).toContain('Reply "go" to approve');
  });
});

describe('buildGate2Message', () => {
  it('lists the figures to check under the scorecard, by story', () => {
    const stories = [reviewed('1', 'A', 8), { ...reviewed('2', 'B', 8), unchecked_figures: ['US$45,000', '4.00–4.25%'] }];
    const msg = buildGate2Message({ stories, totalWordCount: 500, timeRange: 'week', overLengthIds: [] });
    expect(msg).toContain('Figures to check in story 2: US$45,000; 4.00–4.25%');
    expect(msg).not.toContain('Figures to check in story 1');
  });

  it('renders the scorecard and flags failed/over-length stories', () => {
    const stories = [reviewed('1', 'A', 8), reviewed('2', 'B', 5, false)];
    const msg = buildGate2Message({
      stories,
      totalWordCount: 500,
      timeRange: 'month',
      overLengthIds: [],
    });
    expect(msg).toContain('~500 words');
    expect(msg).toContain('Monthly edition');
    expect(msg).toContain('Story 1 "A" — 8/10');
    expect(msg).toContain('Story 2 "B" — 5/10 ⚠️');
    expect(msg).toContain('"publish"');
  });

  it('says the review is unavailable instead of showing 0/10', () => {
    const msg = buildGate2Message({
      stories: [reviewed('1', 'A', 0)],
      totalWordCount: 250,
      timeRange: 'week',
      overLengthIds: [],
    });
    expect(msg).toContain('Story 1 "A" — review unavailable');
    expect(msg).not.toContain('0/10');
  });

  it('says the draft is missing when Charlie wrote no body', () => {
    const msg = buildGate2Message({
      stories: [{ ...reviewed('1', 'A', 0), body: '', word_count: 0 }],
      totalWordCount: 0,
      timeRange: 'week',
      overLengthIds: [],
    });
    expect(msg).toContain('Story 1 "A" — draft missing ⚠️');
  });

  it('switches the heading when held', () => {
    const msg = buildGate2Message({
      stories: [reviewed('1', 'A', 8)],
      totalWordCount: 250,
      timeRange: 'week',
      overLengthIds: [],
      held: true,
    });
    expect(msg).toContain('on hold');
  });
});

describe('buildNoStoriesMessage', () => {
  it('explains an empty pool and asks for no approval', () => {
    const msg = buildNoStoriesMessage({ timeRange: 'fortnight', poolSize: 0 });
    expect(msg).toContain('no stories to run');
    expect(msg).toContain('past fortnight');
    expect(msg).toContain('No approval needed');
    expect(msg).toContain('month'); // suggests widening the window
    // No empty "RECOMMENDED (0 stories)" approval prompt.
    expect(msg).not.toContain('RECOMMENDED');
  });

  it('distinguishes a non-empty pool that produced no usable stories', () => {
    const msg = buildNoStoriesMessage({ timeRange: 'week', poolSize: 3 });
    expect(msg).toContain('3 candidate items');
    expect(msg).toContain('past week');
  });
});

describe('editionLabel', () => {
  it('maps each cadence to its adjective form', () => {
    expect(editionLabel('week')).toBe('Weekly');
    expect(editionLabel('fortnight')).toBe('Fortnightly');
    expect(editionLabel('month')).toBe('Monthly');
  });
});

describe('buildConfirmationMessage', () => {
  it('includes the title, counts, and a deep link', () => {
    const msg = buildConfirmationMessage({
      title: 'BTS Newsletter — May 2026',
      storyCount: 5,
      totalWordCount: 1200,
      hqUrl: 'https://hq.example',
      contentItemId: 'abc-123',
    });
    expect(msg).toContain('"BTS Newsletter — May 2026" — 5 stories, 1200 words');
    expect(msg).toContain('https://hq.example/content/abc-123');
  });
});

describe('toEmailText', () => {
  it('swaps the gate-1 Signal reply instructions for email ones', () => {
    const signal = buildGate1Message({
      candidates: [candidate('a', 'Story A'), candidate('b', 'Story B')],
      recommendedIds: ['a'],
      timeRange: 'week',
    });
    const email = toEmailText(signal);

    expect(email).toContain('Here are my top picks:');
    expect(email).toContain('Approve them, or ask for a swap, in HQ.');
    expect(email).not.toContain('Reply "go"');
    expect(email).not.toContain('reply to approve');
    expect(email).toContain('1. Story A');
    expect(email).toContain('A. Story B');
  });

  it('swaps the gate-2 reply list for a line pointing to the draft and HQ', () => {
    const signal = buildGate2Message({
      stories: [reviewed('a', 'Story A', 8)],
      totalWordCount: 250,
      timeRange: 'week',
      overLengthIds: [],
    });
    const email = toEmailText(signal);

    expect(email).toContain('The full draft is below. In HQ you can publish it');
    expect(email).not.toContain('Full draft attached');
    expect(email).not.toContain('"publish"');
    expect(email).toContain('Story 1 "Story A" — 8/10');
  });

  it('leaves a message without Signal instructions unchanged', () => {
    const msg = buildNoStoriesMessage({ timeRange: 'week', poolSize: 0 });
    expect(toEmailText(msg)).toBe(msg);
  });
});
