import {
  buttonRow,
  countsRow,
  emailHref,
  eyebrowRow,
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

/**
 * The weekly summary: Monday 7 am Melbourne, on by default from the founding
 * cohort (1 Mar 2027), per the Minute email strategy (16 Dec 2026). Headlines
 * out, substance in: each headline links to its edition, and the evidence,
 * figures and narration stay in the app, behind the Service Statement gate.
 */
export interface MinuteFindingLink {
  headline: string;
  /** The edition or section the finding lives in. Tagged `from=weekly` / `from=alert` here. */
  url: string;
  /** The Brief's date, YYYY-MM-DD. */
  editionDate: string;
}

export interface MinuteWeeklySummaryInput {
  /** Last day of the week covered (the Sunday), YYYY-MM-DD. */
  weekEnding: string;
  /** The week's findings, newest first. The first five are shown. */
  findings: MinuteFindingLink[];
  /** Signals that changed in the week. */
  signalChanges: number;
  /** Register entries that changed in the week. */
  registerChanges: number;
  /** Security-relevant wallet changes (launch plan row 37), if any. */
  walletChanges?: Array<{ headline: string; url: string }>;
  /** Minute's home, for "Open Minute". */
  appUrl: string;
  /** The active information-only notice, verbatim. */
  informationNotice: string;
  /** Works without signing in. */
  unsubscribeUrl: string;
}

export const WEEKLY_HEADLINE_LIMIT = 5;

export function renderMinuteWeeklySummary(input: MinuteWeeklySummaryInput): MinuteEmail {
  const week = formatEmailDate(input.weekEnding).replace(/ \d{4}$/, '');
  const subject = `Minute: the week to ${week}`;
  const shown = input.findings.slice(0, WEEKLY_HEADLINE_LIMIT);
  const more = input.findings.length - shown.length;
  const wallet = input.walletChanges ?? [];
  const appUrl = tagEmailLink(input.appUrl, 'weekly');
  const reason = 'You get this summary each Monday as a Minute subscriber.';

  const findingItems = shown.map((f) => ({
    headline: f.headline,
    href: tagEmailLink(f.url, 'weekly'),
    meta: `The Brief, ${formatEmailDate(f.editionDate)}`,
  }));
  const walletItems = wallet.map((w) => ({ headline: w.headline, href: tagEmailLink(w.url, 'weekly') }));

  const signalLabel = input.signalChanges === 1 ? 'Signal changed' : 'Signals changed';
  const registerLabel = input.registerChanges === 1 ? 'Register change' : 'Register changes';
  const quiet = shown.length === 0;
  const lede = quiet
    ? 'Nothing cleared the materiality floor this week, so there are no new findings.'
    : `${input.findings.length === 1 ? 'One finding' : `${input.findings.length} findings`} this week. Each headline opens its edition in Minute.`;
  const moreLine = more > 0 ? `And ${more} more in Minute.` : '';

  const html = minuteEmailShell({
    subject,
    preheader: quiet ? 'A quiet week: no new findings.' : shown[0]!.headline,
    footer: { reason, unsubscribeUrl: input.unsubscribeUrl },
    rows: `${titleRow(quiet ? `A quiet week to ${week}` : `The week to ${week}`)}
              ${paragraphRow(lede)}
              ${quiet ? '' : `${eyebrowRow('Findings')}\n              ${linkListRows(findingItems)}`}
              ${moreLine ? paragraphRow(moreLine, { size: 'small', padding: '12px 0 0 0' }) : ''}
              ${wallet.length ? `${eyebrowRow('Wallet changes', '28px 0 8px 0')}\n              ${linkListRows(walletItems)}` : ''}
              ${eyebrowRow('Also this week', '28px 0 0 0')}
              ${countsRow(
                [
                  { label: signalLabel, value: input.signalChanges },
                  { label: registerLabel, value: input.registerChanges },
                ],
                '12px 0 28px 0',
              )}
              ${buttonRow('Open Minute', { href: appUrl }, '0 0 0 0')}
              ${noticeRow(input.informationNotice)}`,
  });

  const text = [
    quiet ? `A quiet week to ${week}` : `The week to ${week}`,
    '',
    lede,
    '',
    ...shown.flatMap((f, i) => [
      `- ${f.headline} (The Brief, ${formatEmailDate(f.editionDate)})`,
      `  ${findingItems[i]!.href}`,
    ]),
    ...(moreLine ? [moreLine] : []),
    ...(wallet.length
      ? ['', 'Wallet changes', ...wallet.flatMap((w, i) => [`- ${w.headline}`, `  ${walletItems[i]!.href}`])]
      : []),
    '',
    `Also this week: ${input.signalChanges} ${signalLabel}, ${input.registerChanges} ${registerLabel}.`,
    '',
    `Open Minute: ${appUrl}`,
    '',
    input.informationNotice,
    '',
    footerText({ reason, unsubscribeUrl: input.unsubscribeUrl }),
  ].join('\n');

  return { subject, html, text, headers: unsubscribeHeaders(emailHref(input.unsubscribeUrl)) };
}
