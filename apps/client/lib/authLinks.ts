import { siteOrigin } from './siteUrl';

/**
 * Where an emailed sign-in link lands: `/auth/confirm`, on this app's origin.
 *
 * Both send paths pass this as `emailRedirectTo`. The email templates in
 * `supabase/templates/` build the link as
 * `{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email`, so the URL this
 * returns must already carry a query string, or the template's `&` would land
 * in the path. Sign-in carries `next=/` for that reason alone; the confirm
 * action never redirects to it.
 *
 * The invitation token rides along so the confirm action can redeem it once
 * there is a session to redeem it for, as the PKCE callback did before it.
 */
export function confirmUrl(opts: { invite?: string } = {}): string {
  const base = `${siteOrigin()}/auth/confirm`;
  return opts.invite
    ? `${base}?invite=${encodeURIComponent(opts.invite)}`
    : `${base}?next=%2F`;
}
