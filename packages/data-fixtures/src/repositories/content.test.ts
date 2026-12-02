import { describe, expect, it } from 'vitest';
import { testReadContext } from '@platform/data/testing';
import { createFixtureRepositories } from '../bundle';

const ctx = testReadContext();
const { content } = createFixtureRepositories();

describe('fixture content: the inbox reads', () => {
  it('narrows the list to the asked-for statuses', async () => {
    const { items } = await content.listCards(ctx, { statuses: ['idea', 'draft'] });

    expect(items.length).toBeGreaterThan(0);
    expect(new Set(items.map((card) => card.status))).toEqual(new Set(['idea', 'draft']));
  });

  it('lists everything with no status filter', async () => {
    const all = await content.listCards(ctx);
    const empty = await content.listCards(ctx, { statuses: [] });

    expect(empty.total).toBe(all.total);
    expect(new Set(all.items.map((card) => card.status)).size).toBeGreaterThan(2);
  });

  it('counts each status, agreeing with the list', async () => {
    const counts = await content.countByStatus(ctx);
    const { items } = await content.listCards(ctx);

    const total = Object.values(counts).reduce((sum, n) => sum + (n ?? 0), 0);
    expect(total).toBe(items.length);
    expect(counts.draft).toBe(items.filter((card) => card.status === 'draft').length);
  });

  it('cuts the excerpt to the opening paragraph', async () => {
    const { items } = await content.listCards(ctx);
    const custody = items.find((card) => card.id === 'cnt-custody-draft')!;

    expect(custody.excerpt).toMatch(/^A custody provider published a post-mortem/);
    expect(custody.excerpt).not.toContain('The disclosure is the interesting part');
    expect(items.find((card) => card.id === 'cnt-idea')!.excerpt).toBeNull();
  });

  it('flags an image only where the detail has a selected one', async () => {
    const { items } = await content.listCards(ctx);

    for (const card of items) {
      const detail = await content.getDetail(ctx, card.id);
      expect(card.hasImage, card.id).toBe(detail?.image !== null);
    }
    // A flag that is false everywhere passes the loop for the wrong reason.
    expect(items.some((card) => card.hasImage)).toBe(true);
  });

  it('pairs two variants of one story as each other’s siblings', async () => {
    const linkedin = await content.getDetail(ctx, 'cnt-custody-draft');
    const x = await content.getDetail(ctx, 'cnt-custody-draft-x');

    expect(linkedin?.newsItemId).toBe('news-custody-incident');
    expect(linkedin?.siblings.map((s) => s.id)).toEqual(['cnt-custody-draft-x']);
    expect(x?.siblings.map((s) => s.id)).toEqual(['cnt-custody-draft']);
  });

  it('gives a draft with no story no siblings', async () => {
    const detail = await content.getDetail(ctx, 'cnt-flagged');

    expect(detail?.newsItemId).toBeNull();
    expect(detail?.siblings).toEqual([]);
  });

  it('carries the compliance verdict and its reason on the detail', async () => {
    const detail = await content.getDetail(ctx, 'cnt-flagged');

    expect(detail?.complianceStatus).toBe('flagged');
    expect(detail?.complianceRationale).toBeTruthy();
  });
});
