/**
 * The subscriber-facing email for a newsletter issue (The Treasury Block),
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
 *     unsubscribe link that works without signing in (BTS's own page in HQ,
 *     with the reader's signed token filled in by Mailjet at send time)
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
  safeHref,
  type CompanyFooter,
  type RenderedEmail,
} from '../../lib/emailLayout.js';
import { draftToHtml } from './gateEmail.js';

/**
 * The BTS logo for the footer, served by HQ without sign-in
 * (apps/web/public/email-assets). A picture, not inline SVG, because Gmail and
 * Outlook don't show SVG. The file is 120px square with a transparent ground,
 * shown at 40px.
 */
export const FOOTER_LOGO_URL = 'https://hq.btreasury.com.au/email-assets/bts-logo.png';

/**
 * The Treasury Block's mark: the solid gold block from Minute's motifs (28 Dec
 * 2026), turning slowly as an animated GIF above the name. 112px on the band's
 * charcoal, shown at 56px. Outlook on Windows shows its first frame, still.
 */
export const MASTHEAD_BLOCK_URL = 'https://hq.btreasury.com.au/email-assets/treasury-block.gif';

/** The same block, still, beside each story heading: 32px, shown at 16px. */
export const STORY_MARK_URL = 'https://hq.btreasury.com.au/email-assets/block-mark.png';

/**
 * "Block 929,412": the Bitcoin block height, beside the date. The agents set
 * it when they make or update the draft, and HQ sets it again just before it
 * sends or schedules the campaign (lib/newsletter/blockHeight.ts matches this
 * same wording, so keep the two in step).
 */
export function blockLabel(height: number): string {
  return `Block ${Math.round(height).toLocaleString('en-AU')}`;
}

/** The header band's charcoal and its type colours (the Private office look). */
const BAND = { bg: '#1C1B18', title: '#F5F1E6', tagline: '#CDB574', ruleDim: '#6E5A2A' } as const;

/** The issue's date from its title ("The Treasury Block — 26 December 2026"), if it has one. */
export function editionDate(title: string): string | null {
  const m = title.match(/[—–-]\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4})\s*$/);
  return m ? m[1]! : null;
}

/** A 1px horizontal rule as a table, which every mail client draws the same. */
function rule(color: string, margin: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:${margin};"><tr><td height="1" bgcolor="${color}" style="height:1px;background:${color};font-size:0;line-height:0;">&nbsp;</td></tr></table>`;
}

/**
 * The reader's own unsubscribe link: BTS's page in HQ, with the reader's
 * signed token, which Mailjet fills in at send time from the contact property
 * the hand-off sets (lib/unsubscribeToken.ts). A reader with no token yet
 * lands on the page's "email us" fallback.
 */
export const UNSUBSCRIBE_URL = 'https://hq.btreasury.com.au/unsubscribe?t=[[data:unsub_token:""]]';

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
  /** The Bitcoin block height to show beside the date, when known. */
  blockHeight?: number | null;
  /** The feature image the director picked in HQ, under the masthead. */
  featureImage?: FeatureImage | null;
}

/** newsletter_runs.feature_image, as HQ saves it. */
export interface FeatureImage {
  /** Our copy, in the public newsletter-images bucket. */
  url: string;
  /** The publisher, for the credit line ("The Block"). */
  credit?: string | null;
  /** The article the picture came from. */
  credit_url?: string | null;
  /** The story it illustrates, for the picture's alt text. */
  story_title?: string | null;
}

/** A feature image the email can show: our own https copy only. */
export function usableFeatureImage(raw: unknown): FeatureImage | null {
  if (!raw || typeof raw !== 'object') return null;
  const image = raw as Partial<FeatureImage>;
  if (typeof image.url !== 'string' || !safeHref(image.url) || !image.url.startsWith('https://')) return null;
  return {
    url: image.url,
    credit: typeof image.credit === 'string' ? image.credit.trim() || null : null,
    credit_url: typeof image.credit_url === 'string' && safeHref(image.credit_url) ? image.credit_url : null,
    story_title: typeof image.story_title === 'string' ? image.story_title.trim() || null : null,
  };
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
  // Issues saved before 28 Dec 2026 headed their intro "From the team", which
  // Chris didn't like. The intro now opens the issue with no heading.
  body = body.replace(/^##\s+From the team\s*\n+/im, '');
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
    .filter((t) => t && !/^That's it/i.test(t));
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

  const date = editionDate(subject);
  const height = input.blockHeight && input.blockHeight > 0 ? input.blockHeight : null;
  const eyebrow = [height ? blockLabel(height) : null, date].filter(Boolean).join(' · ');

  // ── Plain-text part ──────────────────────────────────────────────────────
  const text = [
    eyebrow,
    publicationName,
    tagline ?? '',
    '',
    toPlainText(body),
    '',
    fromBts ? `${fromBtsHeading.toUpperCase()}\n${fromBts.text.trim()}\n${fromBtsLabel}: ${fromBtsUrl}\n` : '',
    notice,
    '',
    reason,
    `Unsubscribe: ${UNSUBSCRIBE_URL}`,
    '',
    footerText(company),
  ]
    .filter((line, index, all) => line !== '' || all[index - 1] !== '')
    .join('\n');

  // ── HTML part ────────────────────────────────────────────────────────────
  // The masthead: a charcoal band with the turning gold block, the block height
  // and the issue date in small capitals, the name between fine double gold
  // rules, and the tagline in italic.
  const banner = `<tr><td align="center" bgcolor="${BAND.bg}" style="background:${BAND.bg};border-radius:11px 11px 0 0;padding:26px 32px 26px 32px;text-align:center;">
<img src="${escapeHtml(MASTHEAD_BLOCK_URL)}" alt="" width="56" height="56" style="display:block;margin:0 auto ${eyebrow ? '12px' : '16px'} auto;width:56px;height:56px;border:0;" />
${
  eyebrow
    ? `<div style="font-family:${FONT_BODY};font-size:${T.xs};font-weight:600;line-height:1.5;letter-spacing:0.16em;text-transform:uppercase;color:${BAND.tagline};">${escapeHtml(eyebrow)}</div>`
    : ''
}
${rule(C.accent, eyebrow ? '16px 0 3px 0' : '0 0 3px 0')}${rule(BAND.ruleDim, '0 0 18px 0')}
<div style="font-family:${FONT_DISPLAY};font-size:34px;line-height:1.15;letter-spacing:0.01em;color:${BAND.title};">${escapeHtml(publicationName)}</div>
${rule(BAND.ruleDim, '18px 0 3px 0')}${rule(C.accent, tagline ? '0 0 14px 0' : '0')}
${
  tagline
    ? `<div style="font-family:${FONT_DISPLAY};font-style:italic;font-size:15px;line-height:1.4;color:${BAND.tagline};">${escapeHtml(tagline)}</div>`
    : ''
}
</td></tr>`;

  // The feature image runs the full width of the email under the band, with
  // a credit to its publisher beneath it.
  const feature = usableFeatureImage(input.featureImage);
  const credit = feature?.credit
    ? feature.credit_url
      ? `<a href="${escapeHtml(feature.credit_url)}" style="color:${C.textTertiary};text-decoration:underline;">${escapeHtml(feature.credit)}</a>`
      : escapeHtml(feature.credit)
    : '';
  const featureRows = feature
    ? `<tr><td style="padding:0;font-size:0;line-height:0;"><img src="${escapeHtml(feature.url)}" alt="${escapeHtml(
        feature.story_title ?? '',
      )}" width="600" style="display:block;width:100%;max-width:600px;height:auto;border:0;" /></td></tr>${
        credit
          ? `<tr><td style="padding:8px 28px 0 28px;font-family:${FONT_BODY};font-size:${T.xs};line-height:1.4;color:${C.textTertiary};">Picture: ${credit}</td></tr>`
          : ''
      }`
    : '';

  // The footer: the BTS logo, the company's name and its details, centred.
  const details = [
    company.abn ? `ABN ${escapeHtml(company.abn)}` : '',
    company.website && safeHref(company.website)
      ? `<a href="${escapeHtml(company.website)}" style="color:${C.accentDark};text-decoration:none;">${escapeHtml(
          company.website.replace(/^https?:\/\//, '').replace(/\/$/, ''),
        )}</a>`
      : '',
  ]
    .filter(Boolean)
    .join(' &nbsp;·&nbsp; ');
  const footer = `<tr><td align="center" style="padding:26px 28px 28px 28px;text-align:center;border-top:1px solid ${C.border};">
<img src="${escapeHtml(FOOTER_LOGO_URL)}" alt="${escapeHtml(company.name)}" width="40" height="40" style="display:block;margin:0 auto 10px auto;width:40px;height:40px;border:0;" />
<div style="font-family:${FONT_DISPLAY};font-size:15px;line-height:1.4;letter-spacing:0.03em;color:${C.textPrimary};">${escapeHtml(company.name)}</div>
${details ? `<div style="margin-top:4px;font-family:${FONT_BODY};font-size:${T.sm};line-height:1.5;color:${C.textTertiary};">${details}</div>` : ''}
</td></tr>`;

  const slot = fromBts
    ? `<tr><td style="padding:8px 0 20px 0;"><div style="border:1px solid ${C.border};border-radius:8px;padding:14px 18px;background:${C.bg};">
<div style="font-family:${FONT_BODY};font-size:${T.xs};font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:${C.textTertiary};padding-bottom:6px;">${escapeHtml(fromBtsHeading)}</div>
<div style="font-family:${FONT_BODY};font-size:${T.base};line-height:1.55;color:${C.textPrimary};">${escapeHtml(fromBts.text.trim())}</div>
${button(fromBtsUrl!, fromBtsLabel)}
</div></td></tr>`
    : '';

  const noticeHtml = `<tr><td style="padding:8px 0 16px 0;"><div style="background:${C.surfaceSubtle};border-radius:8px;padding:12px 16px;font-family:${FONT_BODY};font-size:${T.sm};line-height:1.55;color:${C.textSecondary};">${escapeHtml(notice)}</div></td></tr>`;

  const preferences = `<tr><td style="padding:0 0 4px 0;font-family:${FONT_BODY};font-size:${T.sm};line-height:1.5;color:${C.textTertiary};">${escapeHtml(reason)} <a href='${UNSUBSCRIBE_URL}' style="color:${C.accentDark};">Unsubscribe</a></td></tr>`;

  const html = emailShell({
    subject,
    preheader,
    company,
    banner: banner + featureRows,
    footer,
    rows: `<tr><td>${draftToHtml(body, { look: 'issue', storyMarkUrl: STORY_MARK_URL })}</td></tr>${slot}${noticeHtml}${preferences}`,
  });

  return { subject, html, text };
}
