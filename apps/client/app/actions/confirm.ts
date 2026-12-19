'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

/**
 * Turning an emailed link or code into a session.
 *
 * Replaces PKCE for Minute's email sign-in. A PKCE link only works in the
 * browser that asked for it, because the code verifier is a cookie there, and
 * on a phone the mail app often opens links in a browser of its own. A
 * `token_hash` carries everything the verification needs, so the link works
 * wherever it is opened, and the six-digit code covers "asked on the laptop,
 * read on the phone".
 *
 * Every redirect here is to a fixed relative path. Nothing in the link chooses
 * where a signed-in person goes.
 */

const CODE_FAILED = 'That code did not work. Check it, or send a new link.';

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Seat the new session on its invitation, if one rode along. A failed
 * redemption leaves a signed-in session with no seat, which `/no-access`
 * explains; both of its explanations are true here.
 */
async function landingFor(supabase: Supabase, invite: string | null): Promise<string> {
  if (!invite) return '/';
  const { error } = await supabase.rpc('redeem_client_invite', { invite_token: invite });
  return error ? '/no-access' : '/';
}

/** Six to ten digits: the project's OTP length is a dashboard setting. */
function readCode(formData: FormData): string {
  return String(formData.get('code') ?? '').replace(/\s+/g, '');
}

/**
 * The button on `/auth/confirm`. The page itself verifies nothing: a link
 * scanner that fetches it (Safe Links in Microsoft 365 does) would otherwise
 * spend the token before the subscriber taps it. Only a press posts here.
 */
export async function confirmLink(formData: FormData): Promise<void> {
  const tokenHash = String(formData.get('token_hash') ?? '');
  const type = String(formData.get('type') ?? '');
  const invite = String(formData.get('invite') ?? '') || null;

  if (!tokenHash || type !== 'email') redirect('/login?error=link');

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ type: 'email', token_hash: tokenHash });
  if (error) redirect('/login?error=link');

  redirect(await landingFor(supabase, invite));
}

/** The code field on `/login`. */
export async function verifySignInCode(
  _previous: { message: string } | null,
  formData: FormData,
): Promise<{ message: string }> {
  const email = String(formData.get('email') ?? '').trim();
  const token = readCode(formData);
  if (!email || !/^\d{6,10}$/.test(token)) return { message: 'Enter the code from the email.' };

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
  if (error) return { message: CODE_FAILED };

  redirect('/');
}

/**
 * The code field on `/invite/[token]`. The address comes from the invitation,
 * never from the form, for the reason `acceptInvite` gives.
 */
export async function verifyInviteCode(
  _previous: { message: string } | null,
  formData: FormData,
): Promise<{ message: string }> {
  const invite = String(formData.get('token') ?? '');
  const token = readCode(formData);
  if (!invite) return { message: 'This invitation link is not valid.' };
  if (!/^\d{6,10}$/.test(token)) return { message: 'Enter the code from the email.' };

  const supabase = await createClient();
  const { data } = await supabase.rpc('client_invite_details', { invite_token: invite });
  const details = data?.[0];
  if (!details) return { message: 'This invitation is no longer valid.' };

  const { error } = await supabase.auth.verifyOtp({ email: details.email, token, type: 'email' });
  if (error) return { message: CODE_FAILED };

  redirect(await landingFor(supabase, invite));
}
