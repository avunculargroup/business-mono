/**
 * The one layout every email a Minute subscriber receives sits in: the Supabase
 * sign-in emails, the invitation, the weekly summary, the daily alert and the
 * Service Statement notice. One file, so a change to the header or the footer
 * reaches all of them at once.
 *
 * Mail clients strip <style> blocks and ignore CSS variables and web fonts, so
 * everything is inline and table-based, as in the team emails
 * (`apps/agents/src/lib/emailLayout.ts`). The hexes are the bts-design tokens.
 * Playfair Display and DM Sans are named first in the stacks for the rare
 * reader who has them installed; nothing is loaded from a font service,
 * because a font request is a request on open, which Minute's "counts only,
 * never content" stance rules out for the same reason as a tracking pixel.
 */

export const MINUTE_ORIGIN = 'https://minute.btreasury.com.au';

/**
 * The BTS mark on the page background. Minute serves it without a session,
 * which is what lets a mail client load it.
 */
export const MINUTE_MARK_URL = `${MINUTE_ORIGIN}/apple-icon.png`;

/**
 * Who every email says it is from. The Spam Act wants sender identification
 * and a way to make contact on every message, factual ones included. These
 * match `company_profile` (read 19 Dec 2026); they are constants rather than a
 * lookup because the Supabase templates are static files pasted into the
 * dashboard, and the two must not disagree.
 */
export const MINUTE_SENDER = {
  tradingName: 'Bitcoin Treasury Solutions',
  abn: '82 683 088 173',
  website: 'https://www.bitcointreasurysolutions.com.au',
  email: 'enquiries@btreasury.com.au',
  privacyUrl: 'https://bitcointreasurysolutions.com.au/privacy',
} as const;

export const MINUTE_EMAIL_COLOURS = {
  bg: '#FAFAF8',
  surface: '#FFFFFF',
  border: '#E8E6E0',
  textPrimary: '#1A1915',
  textSecondary: '#6B6860',
  textTertiary: '#9E9C96',
  surfaceSubtle: '#F4F4F1',
  accent: '#C9A84C',
  accentDark: '#9A7A2E',
} as const;

const C = MINUTE_EMAIL_COLOURS;

const SERIF = "'Playfair Display', Georgia, 'Times New Roman', serif";
const SANS = "'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
const MONO = "'JetBrains Mono', 'SFMono-Regular', Menlo, Consolas, monospace";

/** A rendered email. `headers` carries anything the send path must add, such as List-Unsubscribe. */
export interface MinuteEmail {
  subject: string;
  html: string;
  text: string;
  headers: Record<string, string>;
}

export function escapeEmailHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * A link a renderer was handed. Only http(s) goes into an href; anything else
 * throws, because a template silently dropping a link sends an email whose
 * button does nothing.
 */
export function emailHref(url: string): string {
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) throw new Error(`Not an http(s) link: ${url}`);
  return trimmed;
}

/**
 * Adds `from=<source>` so a visit that started in an email can be told apart
 * from one that started in the app, without an open-tracking pixel.
 */
export function tagEmailLink(url: string, from: string): string {
  const u = new URL(emailHref(url));
  u.searchParams.set('from', from);
  return u.toString();
}

// ── Rows. Each returns one or more `<tr>` for the single-column body table. ──

/** BTS mark, gold rule, then the stacked lockup: Minute over the endorsement line. */
export function headerRows(): string {
  return `<tr><td style="padding:0 0 20px 0;"><img src="${MINUTE_MARK_URL}" alt="BTS" width="40" height="40" style="display:block;width:40px;height:40px;font-family:${SANS};font-size:11px;font-weight:700;line-height:40px;text-align:center;color:${C.textSecondary};background:${C.surfaceSubtle};border-radius:8px;" /></td></tr>
              <tr><td style="padding:0 0 14px 0;"><div style="width:28px;height:2px;line-height:2px;font-size:2px;background:${C.accent};">&nbsp;</div></td></tr>
              <tr><td style="font-family:${SERIF};font-size:26px;line-height:1.15;font-weight:600;color:${C.textPrimary};padding:0 0 8px 0;">Minute</td></tr>
              <tr><td style="font-family:${SANS};font-size:11px;line-height:1.4;font-weight:500;letter-spacing:0.04em;text-transform:uppercase;color:${C.textSecondary};padding:0 0 28px 0;border-bottom:1px solid ${C.border};">by ${MINUTE_SENDER.tradingName}</td></tr>`;
}

/** Small uppercase label, used above a title or a list. */
export function eyebrowRow(label: string, padding = '0 0 8px 0'): string {
  return `<tr><td style="font-family:${SANS};font-size:11px;line-height:1.4;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:${C.textTertiary};padding:${padding};">${escapeEmailHtml(label)}</td></tr>`;
}

/** The serif title under the header. */
export function titleRow(title: string, padding = '28px 0 8px 0'): string {
  return `<tr><td style="font-family:${SERIF};font-size:20px;line-height:1.3;color:${C.textPrimary};padding:${padding};">${escapeEmailHtml(title)}</td></tr>`;
}

export function paragraphRow(
  text: string,
  opts: { size?: 'body' | 'small'; tone?: 'primary' | 'secondary' | 'tertiary'; padding?: string } = {},
): string {
  const size = opts.size === 'small' ? '13px' : '15px';
  const lineHeight = opts.size === 'small' ? '1.55' : '1.6';
  const color =
    opts.tone === 'primary' ? C.textPrimary : opts.tone === 'tertiary' ? C.textTertiary : C.textSecondary;
  return `<tr><td style="font-family:${SANS};font-size:${size};line-height:${lineHeight};color:${color};padding:${opts.padding ?? '0 0 24px 0'};">${escapeEmailHtml(text)}</td></tr>`;
}

/**
 * The gold button. `rawHref` is for the Supabase templates only, whose href is
 * a Go template expression the dashboard fills in, and must reach it as
 * written: escaping its `&` would change the string Supabase stores.
 */
export function buttonRow(
  label: string,
  link: { href: string } | { rawHref: string },
  padding = '0 0 28px 0',
): string {
  const href = 'rawHref' in link ? link.rawHref : escapeEmailHtml(emailHref(link.href));
  return `<tr>
                <td style="padding:${padding};">
                  <table role="presentation" cellpadding="0" cellspacing="0">
                    <tr>
                      <td style="background:${C.accent};border-radius:8px;">
                        <a href="${href}" style="display:inline-block;padding:14px 24px;font-family:${SANS};font-size:15px;line-height:1.3;font-weight:600;color:${C.textPrimary};text-decoration:none;border-radius:8px;">${escapeEmailHtml(label)}</a>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>`;
}

/** A one-time code, large and spaced for reading off another screen. */
export function codeRow(code: string, padding = '0 0 12px 0'): string {
  return `<tr>
                <td style="padding:${padding};">
                  <table role="presentation" cellpadding="0" cellspacing="0">
                    <tr><td style="background:${C.surfaceSubtle};border-radius:8px;padding:12px 18px;font-family:${MONO};font-size:24px;line-height:1.2;letter-spacing:0.2em;color:${C.textPrimary};">${escapeEmailHtml(code)}</td></tr>
                  </table>
                </td>
              </tr>`;
}

export interface EmailListItem {
  headline: string;
  href: string;
  /** Optional line under the headline, such as the edition date. */
  meta?: string;
}

/**
 * Headlines, each a link straight to the thing, divided by hairlines. The
 * headline is the link text, so the whole line is the tap target on a phone.
 */
export function linkListRows(items: EmailListItem[]): string {
  return items
    .map((item, i) => {
      const meta = item.meta
        ? `<div style="font-family:${SANS};font-size:13px;line-height:1.5;color:${C.textTertiary};margin-top:2px;">${escapeEmailHtml(item.meta)}</div>`
        : '';
      const border = i === 0 ? `border-top:1px solid ${C.border};` : '';
      return `<tr><td style="${border}border-bottom:1px solid ${C.border};padding:14px 0;">
                <a href="${escapeEmailHtml(emailHref(item.href))}" style="font-family:${SERIF};font-size:17px;line-height:1.4;color:${C.textPrimary};text-decoration:none;">${escapeEmailHtml(item.headline)}</a>
                ${meta}
              </td></tr>`;
    })
    .join('\n              ');
}

/** Two or three counts side by side, for "what else changed". */
export function countsRow(counts: Array<{ label: string; value: number }>, padding = '24px 0 8px 0'): string {
  const cells = counts
    .map(
      (c) => `<td valign="top" style="padding:0 24px 0 0;">
                        <div style="font-family:${SERIF};font-size:24px;line-height:1.2;color:${C.textPrimary};">${c.value}</div>
                        <div style="font-family:${SANS};font-size:13px;line-height:1.4;color:${C.textSecondary};margin-top:2px;">${escapeEmailHtml(c.label)}</div>
                      </td>`,
    )
    .join('');
  return `<tr><td style="padding:${padding};">
                  <table role="presentation" cellpadding="0" cellspacing="0"><tr>${cells}</tr></table>
                </td></tr>`;
}

/**
 * The information-only notice, verbatim from the active `compliance_documents`
 * row, set apart the way the app's shell sets it apart. Taken as an argument
 * rather than written here, because the app renders the live text and the
 * email must not say something else.
 */
export function noticeRow(text: string, padding = '28px 0 0 0'): string {
  return `<tr><td style="padding:${padding};">
                  <div style="background:${C.surfaceSubtle};border-radius:8px;padding:14px 16px;font-family:${SANS};font-size:13px;line-height:1.55;color:${C.textSecondary};">${escapeEmailHtml(text)}</div>
                </td></tr>`;
}

/** Closing line above a hairline, for "if you didn't ask for this". */
export function closingRow(text: string): string {
  return `<tr><td style="font-family:${SANS};font-size:13px;line-height:1.55;color:${C.textTertiary};padding:20px 0 0 0;border-top:1px solid ${C.border};">${escapeEmailHtml(text)}</td></tr>`;
}

// ── Footer and shell ─────────────────────────────────────────────────────────

export interface FooterInput {
  /** Why this person gets this email, in one sentence. Shown above the unsubscribe link. */
  reason?: string;
  /** Present on every email a subscriber can turn off. Must work without signing in. */
  unsubscribeUrl?: string;
}

function footerHtml(input: FooterInput): string {
  const link = (href: string, label: string) =>
    `<a href="${escapeEmailHtml(href)}" style="color:${C.accentDark};text-decoration:none;">${escapeEmailHtml(label)}</a>`;
  const preference = input.reason || input.unsubscribeUrl
    ? `<div style="margin-bottom:14px;">${input.reason ? escapeEmailHtml(input.reason) : ''}${
        input.unsubscribeUrl
          ? `${input.reason ? ' ' : ''}${link(emailHref(input.unsubscribeUrl), 'Unsubscribe')}`
          : ''
      }</div>`
    : '';
  return `<tr>
          <td style="padding:24px 32px 28px 32px;font-family:${SANS};font-size:13px;line-height:1.5;color:${C.textTertiary};">
            ${preference}<div style="font-weight:600;color:${C.textSecondary};">${MINUTE_SENDER.tradingName}</div>
            <div style="margin-top:2px;">ABN ${MINUTE_SENDER.abn} &nbsp;&middot;&nbsp; ${link(`mailto:${MINUTE_SENDER.email}`, MINUTE_SENDER.email)}</div>
            <div style="margin-top:2px;">${link(MINUTE_SENDER.website, MINUTE_SENDER.website.replace(/^https?:\/\/(www\.)?/, ''))} &nbsp;&middot;&nbsp; ${link(MINUTE_SENDER.privacyUrl, 'Privacy')}</div>
          </td>
        </tr>`;
}

/** The plain-text footer: the same facts, one per line. */
export function footerText(input: FooterInput = {}): string {
  const lines: string[] = [];
  if (input.reason) lines.push(input.reason);
  if (input.unsubscribeUrl) lines.push(`Unsubscribe: ${emailHref(input.unsubscribeUrl)}`);
  if (lines.length) lines.push('');
  lines.push(
    MINUTE_SENDER.tradingName,
    `ABN ${MINUTE_SENDER.abn} · ${MINUTE_SENDER.email}`,
    MINUTE_SENDER.website,
  );
  return lines.join('\n');
}

/**
 * Hidden inbox preview line. The zero-width filler stops clients padding the
 * preview with the first visible text in the body.
 */
function preheaderHtml(text: string): string {
  const filler = '&#847;&zwnj;&nbsp;'.repeat(30);
  return `<div style="display:none;max-height:0;max-width:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${C.bg};opacity:0;">${escapeEmailHtml(text)}${filler}</div>`;
}

export interface ShellInput {
  subject: string;
  preheader: string;
  /** Body rows, after the header. */
  rows: string;
  footer?: FooterInput;
  /** An HTML comment placed after the doctype, for the Supabase source files. */
  comment?: string;
}

/** The whole document: page background, 560px card, header, body, footer. */
export function minuteEmailShell(input: ShellInput): string {
  return `<!DOCTYPE html>${input.comment ? `\n<!--\n${input.comment}\n-->` : ''}
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="color-scheme" content="light" />
<meta name="supported-color-schemes" content="light" />
<title>${escapeEmailHtml(input.subject)}</title>
</head>
<body style="margin:0;padding:0;background:${C.bg};">
${preheaderHtml(input.preheader)}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};">
  <tr>
    <td align="center" style="padding:24px 12px;">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background:${C.surface};border:1px solid ${C.border};border-radius:12px;">
        <tr>
          <td style="padding:32px 32px 0 32px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
              ${headerRows()}
              ${input.rows}
            </table>
          </td>
        </tr>
        ${footerHtml(input.footer ?? {})}
      </table>
    </td>
  </tr>
</table>
</body>
</html>
`;
}

/**
 * List-Unsubscribe headers for the send path. One-click (RFC 8058) is what
 * Gmail and Yahoo ask bulk senders for; the URL must accept a POST.
 */
export function unsubscribeHeaders(unsubscribeUrl: string): Record<string, string> {
  return {
    'List-Unsubscribe': `<${emailHref(unsubscribeUrl)}>, <mailto:${MINUTE_SENDER.email}?subject=unsubscribe>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  };
}

/** "22 March 2027", Melbourne time, from a YYYY-MM-DD date. */
export function formatEmailDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) throw new Error(`Not a YYYY-MM-DD date: ${isoDate}`);
  return new Intl.DateTimeFormat('en-AU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)));
}
