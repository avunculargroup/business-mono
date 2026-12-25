'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { confirmUrl } from '@/lib/authLinks';

/**
 * Sign-in by magic link. There is no password and no sign-up form.
 *
 * `shouldCreateUser: false` is the whole invite-only model in one flag: an
 * address with no auth user gets no link, so the form cannot be used to
 * discover whether an address is a subscriber, and it cannot be used to become
 * one. Accounts are provisioned by a founder, through `/invite`.
 *
 * `emailRedirectTo` is passed for the same reason the invite path passes it:
 * without it the link points at the Supabase project's Site URL, which is
 * localhost until somebody changes it, and the subscriber gets a link their
 * machine cannot resolve. The origin is decided when the mail is sent, so the
 * request that later lands cannot supply it.
 *
 * The email carries a code as well as the link, so the address is returned to
 * the form for the code field. It is the visitor's own input, so echoing it
 * reveals nothing about whether the account exists.
 */
export async function requestSignInLink(
  _previous: { message: string } | null,
  formData: FormData,
): Promise<{ message: string; email?: string }> {
  const email = String(formData.get('email') ?? '').trim();

  if (!email) return { message: 'Enter the email address your invitation was sent to.' };

  const supabase = await createClient();
  await supabase.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: false,
      emailRedirectTo: confirmUrl(),
    },
  });

  // The same message whichever way it went. Telling an anonymous visitor that
  // an address is not a subscriber turns this form into a membership oracle,
  // and the membership list is the client list.
  return {
    message:
      'If that address has a Minute account, a sign-in link and code are on their way. Open '
      + 'the link, or enter the code below. Both expire in an hour.',
    email,
  };
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}
