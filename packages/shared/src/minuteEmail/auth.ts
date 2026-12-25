import {
  buttonRow,
  closingRow,
  codeRow,
  eyebrowRow,
  minuteEmailShell,
  MINUTE_SENDER,
  paragraphRow,
  titleRow,
} from './layout.js';

/**
 * Minute's two Supabase auth emails, as the HTML the dashboard stores. The
 * `{{ … }}` are Supabase's Go template variables, filled in at send time.
 *
 * `magic_link` goes to an existing user (ordinary sign-in); `confirmation`
 * ("Confirm signup") goes to a new one, which is every invitation. The files in
 * `supabase/templates/` are this output, written by
 * `apps/client/lib/authEmails.test.ts` when run with UPDATE_EMAIL_TEMPLATES=1,
 * and checked against it on every other run.
 */
export type MinuteAuthTemplate = 'magic_link' | 'confirmation';

export const MINUTE_AUTH_TEMPLATES: readonly MinuteAuthTemplate[] = ['magic_link', 'confirmation'];

/**
 * The link `/auth/confirm` verifies. RedirectTo always carries a query string
 * (apps/client/lib/authLinks.ts), so the token is appended with `&`.
 */
const CONFIRM_HREF = '{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email';

const COPY: Record<
  MinuteAuthTemplate,
  { subject: string; preheader: string; title: string; lede: string; button: string; codeLabel: string; closing: string }
> = {
  magic_link: {
    subject: 'Your Minute sign-in link',
    preheader: 'Your sign-in link and code for Minute. Both expire in an hour.',
    title: 'Sign in to Minute',
    lede: 'Use the button below to sign in on this device.',
    button: 'Sign in to Minute',
    codeLabel: 'Or enter this code on the sign-in page',
    closing: "If you didn't ask to sign in, you can ignore this email.",
  },
  confirmation: {
    subject: 'Your Minute invitation',
    preheader: 'Your link and code to finish accepting your Minute invitation.',
    title: 'Finish accepting your invitation',
    lede: 'Use the button below to accept your seat and sign in on this device.',
    button: 'Accept and sign in',
    codeLabel: 'Or enter this code on the invitation page',
    closing: `If you weren't expecting an invitation to Minute, you can ignore this email, or let us know at ${MINUTE_SENDER.email}.`,
  },
};

export function renderMinuteAuthTemplate(kind: MinuteAuthTemplate): { subject: string; html: string } {
  const copy = COPY[kind];
  const html = minuteEmailShell({
    subject: copy.subject,
    preheader: copy.preheader,
    comment: [
      `  Minute: "${copy.subject}". Supabase > Authentication > Emails > Templates >`,
      `  ${kind === 'magic_link' ? 'Magic Link' : 'Confirm signup'}. Paste this file whole.`,
      '  Generated from packages/shared/src/minuteEmail/auth.ts. Edit there, then run',
      '  UPDATE_EMAIL_TEMPLATES=1 pnpm --filter @platform/client test -- authEmails',
    ].join('\n'),
    rows: `${titleRow(copy.title)}
              ${paragraphRow(copy.lede)}
              ${buttonRow(copy.button, { rawHref: CONFIRM_HREF })}
              ${eyebrowRow(copy.codeLabel)}
              ${codeRow('{{ .Token }}')}
              ${paragraphRow(
                'Reading this on another device? Enter the code where you asked to sign in. The link and the code work once and expire in an hour.',
                { size: 'small', padding: '0 0 28px 0' },
              )}
              ${closingRow(copy.closing)}`,
  });
  return { subject: copy.subject, html };
}
