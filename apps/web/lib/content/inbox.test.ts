import { describe, expect, it } from 'vitest';
import { ALL_ACCOUNTS, INBOX_STAGES, inboxHref, parseStage, stageOf } from './inbox';

describe('parseStage', () => {
  it('defaults to Drafts for a missing or unknown stage', () => {
    expect(parseStage(undefined)).toBe('draft');
    expect(parseStage('kanban')).toBe('draft');
    expect(parseStage(['scheduled', 'draft'])).toBe('scheduled');
  });

  it('falls back to Drafts for the retired Review stage', () => {
    expect(parseStage('review')).toBe('draft');
  });
});

describe('stageOf', () => {
  it('puts ideas in Drafts and only scheduled posts in Scheduled', () => {
    expect(stageOf('draft').statuses).toEqual(['idea', 'draft']);
    expect(stageOf('scheduled').statuses).toEqual(['scheduled']);
  });

  it('has no Review tab', () => {
    expect(INBOX_STAGES.map((s) => s.label)).toEqual(['Drafts', 'Scheduled', 'Published', 'Archive']);
  });
});

describe('inboxHref', () => {
  it('leaves the defaults out of the URL', () => {
    expect(inboxHref({ stage: 'draft' })).toBe('/content');
  });

  it('carries stage, account and item', () => {
    expect(inboxHref({ stage: 'scheduled', account: 'Chris', item: 'bhutan' })).toBe(
      '/content?stage=scheduled&account=Chris&item=bhutan',
    );
  });

  it('leaves "Mine" out of the URL and spells out All', () => {
    expect(inboxHref({ stage: 'draft', account: null })).toBe('/content');
    expect(inboxHref({ stage: 'draft', account: ALL_ACCOUNTS })).toBe('/content?account=all');
  });

  it('encodes an owner name with spaces and dashes', () => {
    expect(inboxHref({ stage: 'draft', account: 'BTS — Company' })).toBe(
      '/content?account=BTS+%E2%80%94+Company',
    );
  });
});
