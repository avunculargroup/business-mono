import { describe, it, expect, vi } from 'vitest';
import { blockLabel, fetchTipHeight, heightAt, stampBlockHeight, stampLabel } from './blockHeight';

const keys = { apiKey: 'k', secretKey: 's' };
const text = (body: string, status = 200) => new Response(body, { status });
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

describe('block height', () => {
  it('labels a height as the agents do', () => {
    expect(blockLabel(929412)).toBe('Block 929,412');
  });

  it('expects one block per ten minutes ahead, never fewer than now', () => {
    const now = new Date('2026-12-28T12:00:00Z');
    expect(heightAt(929412, new Date('2026-12-29T12:00:00Z'), now)).toBe(929412 + 144);
    expect(heightAt(929412, new Date('2026-12-28T11:00:00Z'), now)).toBe(929412);
  });

  it('replaces only the first label, and leaves text without one alone', () => {
    expect(stampLabel('Block 929,000 · 29 December 2026\nBlock 1 · x', 929412)).toBe(
      'Block 929,412 · 29 December 2026\nBlock 1 · x',
    );
    expect(stampLabel('29 December 2026', 929412)).toBe('29 December 2026');
  });

  it('reads the tip, and gives null for a bad answer', async () => {
    expect(await fetchTipHeight(vi.fn().mockResolvedValue(text('929412\n')))).toBe(929412);
    expect(await fetchTipHeight(vi.fn().mockResolvedValue(text('oops')))).toBeNull();
    expect(await fetchTipHeight(vi.fn().mockRejectedValue(new Error('fetch failed')))).toBeNull();
  });

  it("sets the draft's label to the height now, in both parts", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(text('929412'))
      .mockResolvedValueOnce(json({ Data: [{ 'Html-part': '<div>Block 929,000 · 29 December 2026</div>', 'Text-part': 'Block 929,000 · 29 December 2026' }] }))
      .mockResolvedValueOnce(json({ Data: [{}] }));
    await expect(stampBlockHeight(keys, '42', null, fetchImpl)).resolves.toBe(true);
    const post = fetchImpl.mock.calls[2]!;
    expect((post[1] as RequestInit).method).toBe('POST');
    expect(JSON.parse((post[1] as RequestInit).body as string)).toMatchObject({
      'Html-part': '<div>Block 929,412 · 29 December 2026</div>',
      'Text-part': 'Block 929,412 · 29 December 2026',
    });
  });

  it('changes nothing when the height is unknown or the label missing', async () => {
    const noTip = vi.fn().mockResolvedValueOnce(text('', 503));
    await expect(stampBlockHeight(keys, '42', null, noTip)).resolves.toBe(false);
    expect(noTip).toHaveBeenCalledTimes(1);
    const noLabel = vi
      .fn()
      .mockResolvedValueOnce(text('929412'))
      .mockResolvedValueOnce(json({ Data: [{ 'Html-part': '<div>29 December 2026</div>', 'Text-part': '29 December 2026' }] }));
    await expect(stampBlockHeight(keys, '42', null, noLabel)).resolves.toBe(false);
    expect(noLabel).toHaveBeenCalledTimes(2);
  });
});
