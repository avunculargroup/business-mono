import {
  buttonRow,
  emailHref,
  footerText,
  formatEmailDate,
  linkListRows,
  minuteEmailShell,
  noticeRow,
  paragraphRow,
  tagEmailLink,
  titleRow,
  unsubscribeHeaders,
  type MinuteEmail,
} from './layout.js';
import type { MinuteFindingLink } from './weekly.js';

/**
 * The daily alert: off unless a subscriber turns it on, and sent only on a day
 * the Brief publishes with findings (Minute email strategy, 16 Dec 2026).
 * Never on a quiet, held or failed day, which is why it refuses to render with
 * no findings rather than producing an empty email for a send path to send.
 */
export interface MinuteDailyAlertInput {
  /** The Brief's date, YYYY-MM-DD. */
  editionDate: string;
  /** That day's findings, in Brief order. The first three are shown. */
  findings: Array<Pick<MinuteFindingLink, 'headline' | 'url'>>;
  /** That day's edition. */
  briefUrl: string;
  /** The active information-only notice, verbatim. */
  informationNotice: string;
  /** Works without signing in. */
  unsubscribeUrl: string;
}

export const ALERT_HEADLINE_LIMIT = 3;

export function renderMinuteDailyAlert(input: MinuteDailyAlertInput): MinuteEmail {
  const first = input.findings[0];
  if (!first) throw new Error('A daily alert needs at least one finding. Quiet days send nothing.');

  const date = formatEmailDate(input.editionDate);
  const subject = first.headline;
  const shown = input.findings.slice(0, ALERT_HEADLINE_LIMIT);
  const more = input.findings.length - shown.length;
  const briefUrl = tagEmailLink(input.briefUrl, 'alert');
  const reason = 'You get this alert because you turned on daily alerts in Minute.';
  const items = shown.map((f) => ({ headline: f.headline, href: tagEmailLink(f.url, 'alert') }));
  const lede = `${input.findings.length === 1 ? 'One finding' : `${input.findings.length} findings`} in today's Brief.`;
  const moreLine = more > 0 ? `And ${more} more in today's Brief.` : '';

  const html = minuteEmailShell({
    subject,
    preheader: `The Brief, ${date}. ${lede}`,
    footer: { reason, unsubscribeUrl: input.unsubscribeUrl },
    rows: `${titleRow(`The Brief, ${date}`)}
              ${paragraphRow(lede, { padding: '0 0 16px 0' })}
              ${linkListRows(items)}
              ${moreLine ? paragraphRow(moreLine, { size: 'small', padding: '12px 0 0 0' }) : ''}
              ${buttonRow("Open today's Brief", { href: briefUrl }, '28px 0 0 0')}
              ${noticeRow(input.informationNotice)}`,
  });

  const text = [
    `The Brief, ${date}`,
    '',
    lede,
    '',
    ...shown.flatMap((f, i) => [`- ${f.headline}`, `  ${items[i]!.href}`]),
    ...(moreLine ? [moreLine] : []),
    '',
    `Open today's Brief: ${briefUrl}`,
    '',
    input.informationNotice,
    '',
    footerText({ reason, unsubscribeUrl: input.unsubscribeUrl }),
  ].join('\n');

  return { subject, html, text, headers: unsubscribeHeaders(emailHref(input.unsubscribeUrl)) };
}
