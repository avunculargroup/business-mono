import {
  buttonRow,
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
 * Notice that a new Service Statement version is active. A service message,
 * sent to every subscriber whatever their email settings, because publishing a
 * version re-triggers the disclosure gate for everyone (apps/client/middleware.ts
 * checks the acknowledgement against the active version). It says that, and
 * nothing about what changed: a summary written here could disagree with the
 * document, and the document is the record.
 */
export interface MinuteServiceStatementNoticeInput {
  /** The new version, as in `compliance_documents.version`. */
  version: string;
  /** When it became active, YYYY-MM-DD. */
  effectiveOn: string;
  /** Minute's `/disclosure` page. */
  statementUrl: string;
}

export function renderMinuteServiceStatementNotice(input: MinuteServiceStatementNoticeInput): MinuteEmail {
  const subject = "Minute's Service Statement has changed";
  const url = emailHref(input.statementUrl);
  const lede = `Version ${input.version} of the Service Statement applies from ${formatEmailDate(input.effectiveOn)}. It sets out what Minute is, what it isn't, and how ${MINUTE_SENDER.tradingName} runs it.`;
  const next = 'The next time you open Minute, it shows you the new version to read and acknowledge before anything else.';

  const html = minuteEmailShell({
    subject,
    preheader: `Version ${input.version} applies from ${formatEmailDate(input.effectiveOn)}.`,
    rows: `${titleRow('The Service Statement has changed')}
              ${paragraphRow(lede, { tone: 'primary', padding: '0 0 16px 0' })}
              ${paragraphRow(next)}
              ${buttonRow('Read the new version', { href: url }, '0 0 4px 0')}`,
  });

  const text = [
    'The Service Statement has changed',
    '',
    lede,
    '',
    next,
    '',
    `Read the new version: ${url}`,
    '',
    footerText(),
  ].join('\n');

  return { subject, html, text, headers: {} };
}
