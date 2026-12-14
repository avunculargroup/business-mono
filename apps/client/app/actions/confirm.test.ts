import { beforeEach, describe, expect, it, vi } from 'vitest';

// `redirect` throws in Next, which is what stops the action; the fake does the
// same so a test can read where it was sent.
class Redirect extends Error {
  constructor(public to: string) {
    super(`redirect ${to}`);
  }
}
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Redirect(to);
  },
}));

const verifyOtp = vi.fn();
const rpc = vi.fn();
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { verifyOtp }, rpc }),
}));

import { confirmLink, verifyInviteCode, verifySignInCode } from './confirm';

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

async function landing(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
  } catch (e) {
    if (e instanceof Redirect) return e.to;
    throw e;
  }
  throw new Error('expected a redirect');
}

beforeEach(() => {
  verifyOtp.mockReset().mockResolvedValue({ error: null });
  rpc.mockReset().mockImplementation(async (name: string) =>
    name === 'client_invite_details'
      ? { data: [{ email: 'cfo@example.com' }], error: null }
      : { data: null, error: null },
  );
});

describe('confirmLink', () => {
  it('verifies the token hash and lands on the Brief', async () => {
    expect(await landing(() => confirmLink(form({ token_hash: 'h', type: 'email' })))).toBe('/');
    expect(verifyOtp).toHaveBeenCalledWith({ type: 'email', token_hash: 'h' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each(['magiclink', 'recovery', 'invite', ''])('rejects type %j without verifying', async (type) => {
    expect(await landing(() => confirmLink(form({ token_hash: 'h', type })))).toBe('/login?error=link');
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it('sends a failed verification to the sign-in page with a reason', async () => {
    verifyOtp.mockResolvedValue({ error: { message: 'expired' } });
    const to = await landing(() => confirmLink(form({ token_hash: 'h', type: 'email', invite: 'tok' })));
    expect(to).toBe('/login?error=link');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('redeems an invitation only after the session exists', async () => {
    expect(await landing(() => confirmLink(form({ token_hash: 'h', type: 'email', invite: 'tok' })))).toBe('/');
    expect(rpc).toHaveBeenCalledWith('redeem_client_invite', { invite_token: 'tok' });
    expect(verifyOtp.mock.invocationCallOrder[0]).toBeLessThan(rpc.mock.invocationCallOrder[0]!);
  });

  it('sends a failed redemption to /no-access', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'used' } });
    expect(await landing(() => confirmLink(form({ token_hash: 'h', type: 'email', invite: 'tok' })))).toBe(
      '/no-access',
    );
  });

  it('ignores any destination the link carries', async () => {
    const to = await landing(() =>
      confirmLink(form({ token_hash: 'h', type: 'email', next: 'https://elsewhere.example' })),
    );
    expect(to).toBe('/');
  });
});

describe('verifySignInCode', () => {
  it('verifies the address and code, and lands on the Brief', async () => {
    const to = await landing(() => verifySignInCode(null, form({ email: ' a@example.com ', code: '123 456' })));
    expect(to).toBe('/');
    expect(verifyOtp).toHaveBeenCalledWith({ email: 'a@example.com', token: '123456', type: 'email' });
  });

  it('says so when the code fails', async () => {
    verifyOtp.mockResolvedValue({ error: { message: 'invalid' } });
    const result = await verifySignInCode(null, form({ email: 'a@example.com', code: '123456' }));
    expect(result.message).toMatch(/did not work/);
  });

  it('asks for a code before calling Supabase', async () => {
    const result = await verifySignInCode(null, form({ email: 'a@example.com', code: 'abc' }));
    expect(result.message).toMatch(/Enter the code/);
    expect(verifyOtp).not.toHaveBeenCalled();
  });
});

describe('verifyInviteCode', () => {
  it('takes the address from the invitation, never from the form', async () => {
    const to = await landing(() =>
      verifyInviteCode(null, form({ token: 'tok', code: '12345678', email: 'attacker@example.com' })),
    );
    expect(to).toBe('/');
    expect(verifyOtp).toHaveBeenCalledWith({ email: 'cfo@example.com', token: '12345678', type: 'email' });
    expect(rpc).toHaveBeenCalledWith('redeem_client_invite', { invite_token: 'tok' });
  });

  it('stops at an invitation that is no longer valid', async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    const result = await verifyInviteCode(null, form({ token: 'tok', code: '123456' }));
    expect(result.message).toMatch(/no longer valid/);
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it('does not redeem when the code fails', async () => {
    verifyOtp.mockResolvedValue({ error: { message: 'invalid' } });
    const result = await verifyInviteCode(null, form({ token: 'tok', code: '123456' }));
    expect(result.message).toMatch(/did not work/);
    expect(rpc).not.toHaveBeenCalledWith('redeem_client_invite', expect.anything());
  });
});
