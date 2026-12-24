/**
 * The team email for each morning's Brief headlines.
 *
 * In review mode it asks a founder to publish the edition from /news/daily;
 * otherwise it goes out only when Lex withheld something, to say what. Plain
 * lists, no styling beyond the shared shell.
 *
 * Env:
 *   WEB_APP_URL   Absolute base for the "Review in HQ" button (omitted if unset)
 */
import {
  C,
  FONT_BODY,
  T,
  button,
  emailShell,
  escapeHtml,
  eyebrowRow,
  footerText,
  safeHref,
  titleRow,
  type CompanyFooter,
  type RenderedEmail,
} from '../../lib/emailLayout.js';
import type { EditionNotice } from './run.js';

const ELIGIBILITY_LABEL: Record<string, string> = {
  podcast: 'podcast',
  email_issue: 'newsletter issue',
  unresolved_link: 'link not resolved',
  bad_title: 'title too short',
  unvetted_publisher: 'publisher not vetted',
  ignored_publisher: 'publisher ignored',
  archived: 'archived',
  no_category: 'no category',
  eligible: 'over the limit',
};

const CLASS_LABEL: Record<string, string> = {
  valuation_adjacent: 'reads as a price call',
  advice_adjacent: 'reads as advice',
  solvency_adjacent: "questions a provider's solvency",
};

export function renderEditionEmail(notice: EditionNotice, company: CompanyFooter, webAppUrl?: string): RenderedEmail {
  const day = new Date(`${notice.editionDate}T00:00:00Z`).toLocaleDateString('en-AU', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  const counts = `${notice.ready.length} ready, ${notice.withheld.length} withheld, ${notice.dropped.length} dropped`;
  const subject =
    notice.status === 'pending'
      ? `Brief headlines for ${day}: ${counts}`
      : `Brief headlines for ${day} published, ${notice.withheld.length} withheld`;
  const heading =
    notice.status === 'pending'
      ? "Today's headlines are waiting for you to publish them"
      : `Today's headlines are live in Minute, and Lex held back ${notice.withheld.length}`;

  const readyLines = notice.ready.map(
    (r) => `${r.title} (${r.publisher})${r.origin === 'top_up' ? ' [top-up]' : ''}`,
  );
  const withheldLines = notice.withheld.map(
    (w) => `${w.title} (${w.publisher}): ${w.complianceClass ? CLASS_LABEL[w.complianceClass] ?? w.complianceClass : 'not classified'}${w.notes ? `. ${w.notes}` : ''}`,
  );
  const droppedLines = notice.dropped.map((d) => `${d.title}: ${ELIGIBILITY_LABEL[d.eligibility] ?? d.eligibility}`);

  const href = webAppUrl ? safeHref(`${webAppUrl.replace(/\/$/, '')}/news/daily`) : null;
  const cta = notice.status === 'pending' ? 'Review in HQ' : 'Open in HQ';

  const sections: Array<[string, string[]]> = [
    ['Ready', readyLines],
    ['Withheld by Lex', withheldLines],
    ['Dropped', droppedLines],
  ];

  const text = [
    heading,
    '',
    ...sections.flatMap(([label, lines]) => (lines.length ? [`${label}:`, ...lines.map((l) => `- ${l}`), ''] : [])),
    href ? `${cta}: ${href}` : '',
    '',
    footerText(company),
  ].join('\n');

  const list = (label: string, lines: string[]) =>
    lines.length === 0
      ? ''
      : `<tr><td style="padding:0 0 16px 0;font-family:${FONT_BODY};font-size:${T.base};line-height:1.55;color:${C.textPrimary};"><strong>${escapeHtml(label)}</strong><ul style="margin:6px 0 0 18px;padding:0;">${lines
          .map((l) => `<li style="margin:0 0 4px 0;">${escapeHtml(l)}</li>`)
          .join('')}</ul></td></tr>`;

  const html = emailShell({
    subject,
    preheader: counts,
    company,
    rows: `${eyebrowRow('Brief headlines')}${titleRow(heading, 16)}${sections.map(([l, lines]) => list(l, lines)).join('')}${
      href ? `<tr><td style="padding:4px 0 20px 0;">${button(href, cta)}</td></tr>` : ''
    }`,
  });

  return { subject, html, text };
}
