import {
  buttonRow,
  closingRow,
  emailHref,
  footerText,
  formatEmailDate,
  minuteEmailShell,
  MINUTE_SENDER,
  paragraphRow,
  titleRow,
  type MinuteEmail,
} from './layout.js';

/**
 * The invitation itself: the email that carries an `/invite/<token>` link from
 * hq to a new subscriber. Nothing sends it yet. hq shows the link once and a
 * founder sends it by hand; this gives that email a fixed form, and is what an
 * automated send would use. Accepting it is what triggers the Supabase
 * "Confirm signup" email in `auth.ts`.
 *
 * A service message, not a commercial one, so it carries sender
 * identification and no unsubscribe link.
 */
export interface MinuteInvitationInput {
  /** The invitee's first name, as entered in hq. */
  firstName: string;
  /** The founder sending it, e.g. "Chris Pollard". Signs the email. */
  fromName: string;
  /** The `/invite/<token>` link hq issued. Shown once, so pass it straight through. */
  inviteUrl: string;
  /** The address the invitation was issued for. It only works for that address. */
  email: string;
  /** Last day the link works, YYYY-MM-DD. */
  expiresOn: string;
}

export function renderMinuteInvitation(input: MinuteInvitationInput): MinuteEmail {
  const subject = 'Your invitation to Minute';
  const url = emailHref(input.inviteUrl);
  const until = formatEmailDate(input.expiresOn);

  const intro = `${input.fromName} at ${MINUTE_SENDER.tradingName} has set up a seat for you on Minute: a monitored, sourced view of the Bitcoin landscape for finance professionals.`;
  const steps =
    'Open the invitation, and Minute sends a sign-in link to this address. The first time you sign in, it shows you the Service Statement to read before anything else.';
  const limits = `The invitation works until ${until}, and only for ${input.email}.`;
  const closing = `If you weren't expecting this, you can ignore it, or let us know at ${MINUTE_SENDER.email}.`;

  const html = minuteEmailShell({
    subject,
    preheader: `${input.fromName} has invited you to Minute. The invitation works until ${until}.`,
    rows: `${titleRow(`${input.firstName}, you're invited to Minute`)}
              ${paragraphRow(intro, { tone: 'primary', padding: '0 0 16px 0' })}
              ${paragraphRow(steps)}
              ${buttonRow('Open your invitation', { href: url })}
              ${paragraphRow(limits, { size: 'small', padding: '0 0 20px 0' })}
              ${paragraphRow(input.fromName, { tone: 'primary', padding: '0 0 28px 0' })}
              ${closingRow(closing)}`,
  });

  const text = [
    `${input.firstName}, you're invited to Minute`,
    '',
    intro,
    '',
    steps,
    '',
    `Open your invitation: ${url}`,
    '',
    limits,
    '',
    closing,
    '',
    input.fromName,
    '',
    footerText(),
  ].join('\n');

  return { subject, html, text, headers: {} };
}
