/**
 * The subscriber-facing email for a newsletter issue (The Treasury Note),
 * rendered from the saved issue's markdown — so edits made to the issue in HQ
 * before hand-off are what readers get.
 *
 * What every issue carries, whatever the draft says:
 *   - the publication's name and tagline at the top
 *   - an optional "From BTS" slot (one short line and a link), for pointing
 *     readers at a paid offer; empty unless the routine sets one
 *   - the information-only notice (the active compliance_documents row
 *     verbatim, else the standard line below)
 *   - why the reader gets it, the sender's name, ABN and website, and an
 *     unsubscribe link that works without signing in (Mailjet's own
 *     [[UNSUB_LINK_EN]], filled in by Mailjet at send time)
 */

import {
  C,
  FONT_BODY,
  FONT_DISPLAY,
  T,
  button,
  emailShell,
  escapeHtml,
  footerText,
  logoRow,
  safeHref,
  type CompanyFooter,
  type RenderedEmail,
} from '../../lib/emailLayout.js';
import { draftToHtml } from './gateEmail.js';

/** Mailjet swaps this for the reader's own unsubscribe link at send time. */
export const MAILJET_UNSUBSCRIBE = '[[UNSUB_LINK_EN]]';

/** Used when no information_notice is active in compliance_documents. */
export const DEFAULT_INFORMATION_NOTICE =
  'General information only. It is not financial advice and does not consider your objectives, financial situation or needs.';

export interface FromBts {
  /** One or two sentences, in the team's words. */
  text: string;
  url: string;
  /** Button label, e.g. "See how it works". */
  label?: string | null;
  /** Small heading over the slot; defaults to "From BTS". */
  heading?: string | null;
}

export interface SubscriberEmailInput {
  /** The saved issue's title, used as the subject. */
  title: string;
  /** The saved issue body (content_items.body), as assembled. */
  markdown: string;
  publicationName: string;
  tagline?: string | null;
  company: CompanyFooter;
  /** The information-only notice, verbatim. */
  notice?: string | null;
  fromBts?: FromBts | null;
}

/**
 * The parts of the assembled markdown the subscriber email shows. The title
 * and date line at the top, and the italic tagline/ABN lines at the very end,
 * are dropped because the email's own header and footer carry them.
 */
export function issueBody(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let start = 0;
  if (/^#\s+/.test(lines[start] ?? '')) start++;
  if (/^\*[^*].*\*$/.test((lines[start] ?? '').trim())) start++;
  let end = lines.length;
  const isItalic = (l: string) => /^\*[^*].*\*$/.test(l.trim());
  while (end > start && (lines[end - 1]!.trim() === '' || isItalic(lines[end - 1]!))) end--;
  let body = lines.slice(start, end).join('\n').trim();
  // A leading rule straight under the dropped header is noise.
  body = body.replace(/^-{3,}\s*\n+/, '');
  return body;
}

/** Markdown links as "text (url)" and emphasis markers dropped, for the text part. */
function toPlainText(markdown: string): string {
  return markdown
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '$1 ($2)')
    .replace(/^#{1,3}\s+(.*)$/gm, (_m, h: string) => h.toUpperCase())
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1');
}

function storyTitles(body: string): string[] {
  return [...body.matchAll(/^##\s+(.+)$/gm)]
    .map((m) => (m[1] ?? '').trim())
    .filter((t) => t && t !== 'From the team' && !/^That's it/i.test(t));
}

export function renderSubscriberEmail(input: SubscriberEmailInput): RenderedEmail {
  const { company, publicationName } = input;
  const subject = input.title.trim() || publicationName;
  const tagline = input.tagline?.trim() || null;
  const notice = input.notice?.trim() || DEFAULT_INFORMATION_NOTICE;
  const body = issueBody(input.markdown);
  const titles = storyTitles(body);
  const preheader = titles.slice(0, 3).join(' · ') || tagline || publicationName;
  const reason = `You're getting ${publicationName} because you signed up for it${
    company.website ? ` at ${company.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}` : ''
  }.`;

  const fromBtsUrl = input.fromBts?.url ? safeHref(input.fromBts.url) : null;
  const fromBts = input.fromBts?.text?.trim() && fromBtsUrl ? input.fromBts : null;
  const fromBtsHeading = fromBts?.heading?.trim() || 'From BTS';
  const fromBtsLabel = fromBts?.label?.trim() || 'Find out more';

  // ── Plain-text part ──────────────────────────────────────────────────────
  const text = [
    publicationName,
    tagline ?? '',
    '',
    toPlainText(body),
    '',
    fromBts ? `${fromBtsHeading.toUpperCase()}\n${fromBts.text.trim()}\n${fromBtsLabel}: ${fromBtsUrl}\n` : '',
    notice,
    '',
    reason,
    `Unsubscribe: ${MAILJET_UNSUBSCRIBE}`,
    '',
    footerText(company),
  ]
    .filter((line, index, all) => line !== '' || all[index - 1] !== '')
    .join('\n');

  // ── HTML part ────────────────────────────────────────────────────────────
  const header = `${logoRow()}
<tr><td style="font-family:${FONT_DISPLAY};font-size:${T.lg};line-height:1.25;color:${C.textPrimary};padding-bottom:2px;">${escapeHtml(publicationName)}</td></tr>
${tagline ? `<tr><td style="font-family:${FONT_BODY};font-size:${T.sm};line-height:1.4;color:${C.textSecondary};padding-bottom:12px;">${escapeHtml(tagline)}</td></tr>` : ''}`;

  const slot = fromBts
    ? `<tr><td style="padding:8px 0 20px 0;"><div style="border:1px solid ${C.border};border-radius:8px;padding:14px 18px;background:${C.bg};">
<div style="font-family:${FONT_BODY};font-size:${T.xs};font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:${C.textTertiary};padding-bottom:6px;">${escapeHtml(fromBtsHeading)}</div>
<div style="font-family:${FONT_BODY};font-size:${T.base};line-height:1.55;color:${C.textPrimary};">${escapeHtml(fromBts.text.trim())}</div>
${button(fromBtsUrl!, fromBtsLabel)}
</div></td></tr>`
    : '';

  const noticeHtml = `<tr><td style="padding:8px 0 16px 0;"><div style="background:${C.surfaceSubtle};border-radius:8px;padding:12px 16px;font-family:${FONT_BODY};font-size:${T.sm};line-height:1.55;color:${C.textSecondary};">${escapeHtml(notice)}</div></td></tr>`;

  const preferences = `<tr><td style="padding:0 0 4px 0;font-family:${FONT_BODY};font-size:${T.sm};line-height:1.5;color:${C.textTertiary};">${escapeHtml(reason)} <a href="${MAILJET_UNSUBSCRIBE}" style="color:${C.accentDark};">Unsubscribe</a></td></tr>`;

  const html = emailShell({
    subject,
    preheader,
    company,
    rows: `${header}<tr><td>${draftToHtml(body)}</td></tr>${slot}${noticeHtml}${preferences}`,
  });

  return { subject, html, text };
}
