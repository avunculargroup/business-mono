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
import { BRIEF_NO_CREDIT_SKIPPED } from '@platform/shared';
import type { EditionNotice, VetNotice } from './run.js';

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
  const subject = notice.noCredit
    ? `Brief headlines for ${day}: not checked, the model ran out of credit`
    : notice.status === 'pending'
      ? `Brief headlines for ${day}: ${counts}`
      : `Brief headlines for ${day} published, ${notice.withheld.length} withheld`;
  const heading = notice.noCredit
    ? "Lex couldn't check today's headlines because the model ran out of credit"
    : notice.status === 'pending'
      ? "Today's headlines are waiting for you to publish them"
      : `Today's headlines are live in Minute, and Lex held back ${notice.withheld.length}`;
  // Said once, above the lists, so the morning's reader knows what to do.
  const lede = notice.noCredit
    ? "Only the editor's picks are waiting, unchecked. Top-ups and stories from new sites were left out. Top up the model credit and press Run Lex again in HQ, or check the picks yourself."
    : null;

  const readyLines = notice.ready.map(
    (r) => `${r.title} (${r.publisher})${r.origin === 'top_up' ? ' [top-up]' : ''}`,
  );
  const withheldLines = notice.withheld.map((w) =>
    notice.noCredit
      ? `${w.title} (${w.publisher})`
      : `${w.title} (${w.publisher}): ${w.complianceClass ? CLASS_LABEL[w.complianceClass] ?? w.complianceClass : 'not classified'}${w.notes ? `. ${w.notes}` : ''}`,
  );
  const droppedLines = notice.dropped.map(
    (d) =>
      `${d.title}: ${d.notes === BRIEF_NO_CREDIT_SKIPPED ? 'left out, no model credit to check it' : ELIGIBILITY_LABEL[d.eligibility] ?? d.eligibility}`,
  );

  const href = webAppUrl ? safeHref(`${webAppUrl.replace(/\/$/, '')}/news/daily`) : null;
  const cta = notice.status === 'pending' ? 'Review in HQ' : 'Open in HQ';

  const vetLines = notice.toVet.map(
    (v) => `${v.title} (${v.host}): ${v.platform ? 'keep or leave this one story' : 'approve the site, or keep just this story'}`,
  );
  const quoteLines = notice.quote
    ? [`“${notice.quote.text}” ${notice.quote.speaker}, from ${notice.quote.title}`]
    : [];
  const sections: Array<[string, string[]]> = [
    ['Ready', readyLines],
    ['Quote of the day', quoteLines],
    ['New sites to vet', vetLines],
    [notice.noCredit ? 'Waiting for you, unchecked' : 'Withheld by Lex', withheldLines],
    ['Dropped', droppedLines],
  ];

  const text = [
    heading,
    '',
    ...(lede ? [lede, ''] : []),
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
    rows: `${eyebrowRow('Brief headlines')}${titleRow(heading, 16)}${
      lede
        ? `<tr><td style="padding:0 0 16px 0;font-family:${FONT_BODY};font-size:${T.base};line-height:1.55;color:${C.textPrimary};">${escapeHtml(lede)}</td></tr>`
        : ''
    }${sections.map(([l, lines]) => list(l, lines)).join('')}${
      href ? `<tr><td style="padding:4px 0 20px 0;">${button(href, cta)}</td></tr>` : ''
    }`,
  });

  return { subject, html, text };
}

/**
 * The email to whoever vets publishers, once per run, when today's picks
 * include stories from sites nobody has vetted. Approving a site there lets
 * its stories into Minute; the link opens the vetting list on News sources.
 */
export function renderVetEmail(notice: VetNotice, company: CompanyFooter, webAppUrl?: string): RenderedEmail {
  const n = notice.sites.length;
  const subject = n === 1 ? `1 new site to vet: ${notice.sites[0]!.host}` : `${n} new sites to vet for Brief headlines`;
  const heading =
    n === 1
      ? 'A story picked today came from a site that has not been vetted'
      : `Stories picked today came from ${n} sites that have not been vetted`;
  const intro =
    "Each story waits in this morning's review. Approve the site and the story goes in with it, or keep just the story. A platform such as LinkedIn is never approved as a whole, so its stories are kept one at a time.";
  const href = webAppUrl ? safeHref(`${webAppUrl.replace(/\/$/, '')}/news/daily`) : null;

  const text = [
    heading,
    '',
    intro,
    '',
    ...notice.sites.flatMap((site) => [`${siteLabel(site)}:`, ...site.titles.map((t) => `- ${t}`), '']),
    href ? `Vet in HQ: ${href}` : '',
    '',
    footerText(company),
  ].join('\n');

  const sites = notice.sites
    .map(
      (site) =>
        `<tr><td style="padding:0 0 14px 0;font-family:${FONT_BODY};font-size:${T.base};line-height:1.55;color:${C.textPrimary};"><strong>${escapeHtml(siteLabel(site))}</strong><ul style="margin:6px 0 0 18px;padding:0;">${site.titles
          .map((t) => `<li style="margin:0 0 4px 0;">${escapeHtml(t)}</li>`)
          .join('')}</ul></td></tr>`,
    )
    .join('');

  const html = emailShell({
    subject,
    preheader: intro,
    company,
    rows: `${eyebrowRow('Sites to vet')}${titleRow(heading, 16)}<tr><td style="padding:0 0 16px 0;font-family:${FONT_BODY};font-size:${T.base};line-height:1.55;color:${C.textSecondary};">${escapeHtml(intro)}</td></tr>${sites}${
      href ? `<tr><td style="padding:4px 0 20px 0;">${button(href, 'Vet in HQ')}</td></tr>` : ''
    }`,
  });

  return { subject, html, text };
}

function siteLabel(site: VetNotice['sites'][number]): string {
  if (site.platform) return `${site.host} (platform: vet the story)`;
  if (site.suggestion === 'approve') return `${site.host} (Lex suggests approving)`;
  if (site.suggestion === 'ignore') return `${site.host} (Lex suggests ignoring)`;
  return site.host;
}
