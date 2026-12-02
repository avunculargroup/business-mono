import { describe, expect, it } from 'vitest';
import { inboxHref, parseStage, stageOf } from './inbox';

describe('parseStage', () => {
  it('defaults to Drafts for a missing or unknown stage', () => {
    expect(parseStage(undefined)).toBe('draft');
    expect(parseStage('kanban')).toBe('draft');
    expect(parseStage(['review', 'draft'])).toBe('review');
  });
});

describe('stageOf', () => {
  it('puts ideas in Drafts and approved posts in Scheduled', () => {
    expect(stageOf('draft').statuses).toEqual(['idea', 'draft']);
    expect(stageOf('scheduled').statuses).toEqual(['approved', 'scheduled']);
  });
});

describe('inboxHref', () => {
  it('leaves the defaults out of the URL', () => {
    expect(inboxHref({ stage: 'draft' })).toBe('/content');
  });

  it('carries stage, account and item', () => {
    expect(inboxHref({ stage: 'review', account: 'Chris', item: 'bhutan' })).toBe(
      '/content?stage=review&account=Chris&item=bhutan',
    );
  });

  it('encodes an owner name with spaces and dashes', () => {
    expect(inboxHref({ stage: 'draft', account: 'BTS — Company' })).toBe(
      '/content?account=BTS+%E2%80%94+Company',
    );
  });
});
