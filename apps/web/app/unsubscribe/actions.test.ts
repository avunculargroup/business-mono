import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeUnsubToken } from '@/lib/newsletter/unsubscribeToken';

const { redirect, unsubscribeContact } = vi.hoisted(() => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT ${url}`);
  }),
  unsubscribeContact: vi.fn(async () => undefined),
}));
vi.mock('next/navigation', () => ({ redirect }));
vi.mock('@/lib/newsletter/mailjetCampaign', () => ({
  mailjetKeysFromEnv: () => ({ apiKey: 'k', secretKey: 'sec' }),
}));
vi.mock('@/lib/newsletter/mailjetContacts', () => ({ unsubscribeContact }));

import { unsubscribe } from './actions';

const form = (t: string) => {
  const f = new FormData();
  f.set('t', t);
  return f;
};

beforeEach(() => {
  redirect.mockClear();
  unsubscribeContact.mockClear();
});

describe('unsubscribe', () => {
  it('takes the address the token names off its list', async () => {
    const t = makeUnsubToken(7, 'reader@example.com', 'sec');
    await expect(unsubscribe(form(t))).rejects.toThrow(/state=done/);
    expect(unsubscribeContact).toHaveBeenCalledWith({ apiKey: 'k', secretKey: 'sec' }, 7, 'reader@example.com');
  });

  it('does nothing for a forged or missing token', async () => {
    const forged = makeUnsubToken(7, 'reader@example.com', 'not-our-key');
    await expect(unsubscribe(form(forged))).rejects.toThrow(/state=invalid/);
    await expect(unsubscribe(form(''))).rejects.toThrow(/state=invalid/);
    expect(unsubscribeContact).not.toHaveBeenCalled();
  });

  it('says so when Mailjet refuses', async () => {
    unsubscribeContact.mockRejectedValueOnce(new Error('Mailjet said no'));
    const t = makeUnsubToken(7, 'reader@example.com', 'sec');
    await expect(unsubscribe(form(t))).rejects.toThrow(/state=failed/);
  });
});
