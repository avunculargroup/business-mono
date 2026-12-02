import { describe, expect, it } from 'vitest';
import { fakeContentCard } from '@/test/mocks/repositories';
import { groupIntoStories } from './stories';

const card = fakeContentCard;

describe('groupIntoStories', () => {
  it('pairs the drafts of one news story into one row', () => {
    const stories = groupIntoStories([
      card({ id: 'li', newsItemId: 'story-1', platform: 'linkedin', accountName: 'Chris (LinkedIn)' }),
      card({ id: 'x', newsItemId: 'story-1', platform: 'twitter_x', accountName: 'Chris (X)' }),
    ]);

    expect(stories).toHaveLength(1);
    expect(stories[0].key).toBe('story-1');
    expect(stories[0].cards.map((c) => c.id)).toEqual(['li', 'x']);
  });

  it('keeps an item with no story as a story of its own', () => {
    const stories = groupIntoStories([
      card({ id: 'a', newsItemId: null }),
      card({ id: 'b', newsItemId: null }),
    ]);

    expect(stories.map((s) => s.key)).toEqual(['a', 'b']);
  });

  it('orders variants by owner, then LinkedIn before X', () => {
    const [story] = groupIntoStories([
      card({ id: 'chris-x', newsItemId: 's', platform: 'twitter_x', accountName: 'Chris (X)' }),
      card({ id: 'carri-li', newsItemId: 's', platform: 'linkedin', accountName: 'Carri (LinkedIn)' }),
      card({ id: 'chris-li', newsItemId: 's', platform: 'linkedin', accountName: 'Chris (LinkedIn)' }),
    ]);

    expect(story.cards.map((c) => c.id)).toEqual(['carri-li', 'chris-li', 'chris-x']);
  });

  it('dates a story by its newest variant and sorts stories newest first', () => {
    const stories = groupIntoStories([
      card({ id: 'old', newsItemId: 'old-story', createdAt: '2026-11-28T19:40:00Z' }),
      card({ id: 'new-li', newsItemId: 'new-story', createdAt: '2026-11-30T19:40:00Z' }),
      card({ id: 'new-x', newsItemId: 'new-story', createdAt: '2026-11-30T19:41:00Z' }),
    ]);

    expect(stories.map((s) => s.key)).toEqual(['new-story', 'old-story']);
    expect(stories[0].createdAt).toBe('2026-11-30T19:41:00Z');
  });

  it('returns nothing for no cards', () => {
    expect(groupIntoStories([])).toEqual([]);
  });
});
