/**
 * Emails the director at each newsletter step: the stories to pick, the draft
 * to review, a hold, the saved issue, an empty week or a failed run.
 *
 * Signal stays the place to answer by reply; the email is for the director who
 * works from their inbox, and it points into /content, where every decision
 * can already be made. It goes to the team member whose Signal number the run
 * notifies, so both channels reach the same person, and to the whole team only
 * when no such member is found.
 *
 * Best-effort, like the Signal notification: it never throws, so email can
 * never fail or wedge run handling.
 *
 * Env:
 *   WEB_APP_URL   Absolute base for the "Open in HQ" button (omitted if unset)
 */

import { supabase } from '@platform/db';
import {
  C,
  FONT_BODY,
  FONT_DISPLAY,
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
import { deliverTeamEmail, loadCompanyFooter } from '../../lib/sendNewsDigest.js';
import { createLogger } from '../../lib/logger.js';
import { toEmailText } from './messages.js';

const log = createLogger('newsletter-email');

export type GateEmailKind =
  | 'topics'
  | 'draft'
  | 'held'
  | 'saved'
  | 'no_stories'
  | 'failed'
  | 'mailjet_ready'
  | 'mailjet_not_set_up'
  | 'mailjet_failed';

const SUBJECT: Record<GateEmailKind, string> = {
  topics: "Newsletter: pick this week's stories",
  draft: 'Newsletter: the draft is ready to review',
  held: 'Newsletter on hold: the draft is still waiting',
  saved: 'Newsletter saved: ready to schedule',
  no_stories: 'Newsletter: no stories to run',
  failed: "Newsletter: the run didn't finish",
  mailjet_ready: 'Newsletter: the draft campaign is ready in Mailjet',
  mailjet_not_set_up: "Newsletter: saved, but Mailjet isn't set up yet",
  mailjet_failed: "Newsletter: saved, but the Mailjet draft didn't work",
};

const BUTTON_LABEL: Record<GateEmailKind, string> = {
  topics: 'Review the stories in HQ',
  draft: 'Review the draft in HQ',
  held: 'Open the draft in HQ',
  saved: 'Open it in HQ',
  no_stories: 'Open HQ',
  failed: 'Open HQ',
  mailjet_ready: 'Open Mailjet',
  mailjet_not_set_up: 'Open it in HQ',
  mailjet_failed: 'Open it in HQ',
};

/** Where the Mailjet-ready email's button goes. */
export const MAILJET_APP_URL = 'https://app.mailjet.com/';

export interface GateEmailInput {
  kind: GateEmailKind;
  /** The gate message as sent to Signal; its reply instructions are rewritten for email. */
  message: string;
  /** The assembled draft, shown under the message at the draft and hold steps. */
  draftMarkdown?: string;
  /** Absolute base URL of the internal app; the button is omitted when unset. */
  webAppUrl?: string;
  /** Overrides where the button goes (the Mailjet-ready email opens Mailjet). */
  buttonHref?: string;
  company: CompanyFooter;
}

/** Inline **bold**, *italic* and [text](url) on already-escaped text. */
function inline(escaped: string): string {
  return escaped
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, label: string, url: string) => {
      const href = safeHref(url.replace(/&amp;/g, '&'));
      return href
        ? `<a href="${escapeHtml(href)}" style="color:${C.accentDark};">${label}</a>`
        : match;
    })
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
}

// Story headings in a reader's issue: between the lede size and the title size.
// The issue's look (these headings and gold dividers) is draftToHtml's
// look: 'issue'; the director's gate emails keep the plain one.
export const STORY_HEADING_SIZE = '19px';

/**
 * The assembled newsletter markdown as email HTML. Covers what assembly.ts
 * writes — headings, rules, paragraphs, emphasis and links — and nothing more.
 */
export function draftToHtml(
  markdown: string,
  opts: { look?: 'gate' | 'issue'; storyMarkUrl?: string } = {},
): string {
  const issue = opts.look === 'issue';
  const blocks = markdown
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);
  return blocks
    .map((block) => {
      if (/^-{3,}$/.test(block)) {
        // Gold in a reader's issue, to match the masthead's rules: Chris asked
        // for gold dividers (28 Dec 2026).
        return `<hr style="border:none;border-top:1px solid ${issue ? C.accent : C.border};margin:${issue ? '20px' : '16px'} 0;" />`;
      }
      const heading = /^(#{1,3})\s+(.*)$/.exec(block);
      if (heading) {
        const text = inline(escapeHtml(heading[2] ?? ''));
        // Readers' issues raise the story headings a step: Chris wanted them to
        // stand out "a little bit more, not too much" (28 Dec 2026). A larger
        // size, semibold and more room above, still in the body's colour.
        if (issue && heading[1] !== '#') {
          // The Treasury Block's still gold block beside each heading.
          const mark = opts.storyMarkUrl
            ? `<img src="${escapeHtml(opts.storyMarkUrl)}" alt="" width="16" height="16" style="display:inline-block;width:16px;height:16px;border:0;vertical-align:-1px;margin-right:10px;" />`
            : '';
          return `<p style="margin:26px 0 8px 0;font-family:${FONT_DISPLAY};font-size:${STORY_HEADING_SIZE};font-weight:600;line-height:1.3;letter-spacing:0.005em;color:${C.textPrimary};">${mark}${text}</p>`;
        }
        const size = heading[1] === '#' ? T.lg : T.md;
        return `<p style="margin:16px 0 6px 0;font-family:${FONT_DISPLAY};font-size:${size};line-height:1.3;color:${C.textPrimary};">${text}</p>`;
      }
      const body = block
        .split('\n')
        .map((line) => inline(escapeHtml(line)))
        .join('<br />');
      return `<p style="margin:0 0 12px 0;font-family:${FONT_BODY};font-size:${T.base};line-height:1.55;color:${C.textPrimary};">${body}</p>`;
    })
    .join('');
}

export function renderGateEmail(input: GateEmailInput): RenderedEmail {
  const { kind, company } = input;
  const subject = SUBJECT[kind];
  const lines = toEmailText(input.message).split('\n');
  // The first line of a gate message is its heading and the rest its body. A
  // one-line message (the failure notice) becomes the body under the subject.
  const rest = lines.slice(1).join('\n').trim();
  const heading = rest ? (lines[0] ?? '').trim() : subject;
  const body = rest || input.message.trim();
  const href = input.buttonHref
    ? safeHref(input.buttonHref)
    : input.webAppUrl
      ? `${input.webAppUrl.replace(/\/$/, '')}/content?item=newsletter-review`
      : null;
  const showDraft = (kind === 'draft' || kind === 'held') && Boolean(input.draftMarkdown?.trim());

  // ── Plain-text part ──────────────────────────────────────────────────────
  const text = [
    heading,
    '',
    body,
    href ? `\n${BUTTON_LABEL[kind]}: ${href}` : '',
    showDraft ? `\n---\n\n${input.draftMarkdown!.trim()}` : '',
    '',
    footerText(company),
  ]
    .filter((line, index, all) => line !== '' || all[index - 1] !== '')
    .join('\n');

  // ── HTML part ────────────────────────────────────────────────────────────
  const paragraphs = body
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map(
      (p) =>
        `<p style="margin:0 0 12px 0;font-family:${FONT_BODY};font-size:${T.base};line-height:1.55;color:${C.textPrimary};">${p
          .split('\n')
          .map((line) => escapeHtml(line))
          .join('<br />')}</p>`,
    )
    .join('');

  const cta = href
    ? `<tr><td style="padding:4px 0 20px 0;">${button(href, BUTTON_LABEL[kind])}</td></tr>`
    : '';
  const draft = showDraft
    ? `<tr><td style="padding:0 0 24px 0;"><div style="border:1px solid ${C.border};border-radius:8px;padding:4px 18px 8px 18px;background:${C.bg};">${draftToHtml(
        input.draftMarkdown!,
      )}</div></td></tr>`
    : '';

  const html = emailShell({
    subject,
    preheader: body.split('\n').find((l) => l.trim()) ?? heading,
    company,
    rows: `${eyebrowRow('Newsletter')}${titleRow(heading, 16)}<tr><td>${paragraphs}</td></tr>${cta}${draft}`,
  });

  return { subject, html, text };
}

/** The team member whose Signal number this run notifies, if any. */
async function approverId(signalNumber: string | null): Promise<string | null> {
  if (!signalNumber) return null;
  const { data } = await supabase
    .from('team_members')
    .select('id')
    .eq('signal_number', signalNumber)
    .maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

/** Send the email for one newsletter step. Never throws. */
export async function sendGateEmail(args: {
  runId: string;
  signalNumber: string | null;
  kind: GateEmailKind;
  message: string;
  draftMarkdown?: string;
  buttonHref?: string;
}): Promise<void> {
  try {
    const [company, id] = await Promise.all([loadCompanyFooter(), approverId(args.signalNumber)]);
    const email = renderGateEmail({
      kind: args.kind,
      message: args.message,
      draftMarkdown: args.draftMarkdown,
      webAppUrl: process.env['WEB_APP_URL'],
      buttonHref: args.buttonHref,
      company,
    });
    await deliverTeamEmail(
      { id: args.runId, title: email.subject },
      email,
      id ? { recipientIds: [id] } : undefined,
    );
  } catch (err) {
    log.warn({ err, runId: args.runId }, 'newsletter email failed (continuing)');
  }
}
