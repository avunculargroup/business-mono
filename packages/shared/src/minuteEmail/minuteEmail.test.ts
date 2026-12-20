import { describe, expect, it } from 'vitest';
import {
  MINUTE_AUTH_TEMPLATES,
  MINUTE_SENDER,
  renderMinuteAuthTemplate,
  renderMinuteDailyAlert,
  renderMinuteInvitation,
  renderMinuteServiceStatementNotice,
  renderMinuteWeeklySummary,
  type MinuteEmail,
} from './index.js';
import { tagEmailLink } from './layout.js';

const ORIGIN = 'https://minute.btreasury.com.au';
const NOTICE = 'NOTICE-VERBATIM';
const UNSUB = `${ORIGIN}/unsubscribe/abc`;

const finding = (n: number, date = '2027-03-05') => ({
  headline: `Finding number ${n}`,
  url: `${ORIGIN}/editions/${date}`,
  editionDate: date,
});

const weekly = (overrides: Partial<Parameters<typeof renderMinuteWeeklySummary>[0]> = {}) =>
  renderMinuteWeeklySummary({
    weekEnding: '2027-03-07',
    findings: [finding(1), finding(2)],
    signalChanges: 3,
    registerChanges: 1,
    appUrl: `${ORIGIN}/`,
    informationNotice: NOTICE,
    unsubscribeUrl: UNSUB,
    ...overrides,
  });

const alert = (findings = [finding(1), finding(2)]) =>
  renderMinuteDailyAlert({
    editionDate: '2027-03-05',
    findings,
    briefUrl: `${ORIGIN}/editions/2027-03-05`,
    informationNotice: NOTICE,
    unsubscribeUrl: UNSUB,
  });

const invitation = () =>
  renderMinuteInvitation({
    firstName: 'Sam',
    fromName: 'Chris Pollard',
    inviteUrl: `${ORIGIN}/invite/token123`,
    email: 'sam@example.com',
    expiresOn: '2027-01-26',
  });

const statement = () =>
  renderMinuteServiceStatementNotice({
    version: '1.1',
    effectiveOn: '2027-03-01',
    statementUrl: `${ORIGIN}/disclosure`,
  });

const subscriberEmails: Array<[string, () => MinuteEmail]> = [
  ['weekly summary', () => weekly()],
  ['daily alert', () => alert()],
];
const serviceEmails: Array<[string, () => MinuteEmail]> = [
  ['invitation', invitation],
  ['Service Statement notice', statement],
];

/** Visible words only: tags, entities and URLs stripped. */
function visibleWords(email: { subject: string; html: string }): string {
  const body = email.html
    .replace(/<head>[\s\S]*?<\/head>/, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[#a-z0-9]+;/gi, ' ');
  return `${email.subject} ${body}`.replace(/https?:\/\/\S+|\S+@\S+/g, ' ');
}

describe('every Minute email', () => {
  const all: Array<[string, () => { subject: string; html: string }]> = [
    ...subscriberEmails,
    ...serviceEmails,
    ...MINUTE_AUTH_TEMPLATES.map((k) => [`auth ${k}`, () => renderMinuteAuthTemplate(k)] as [string, () => { subject: string; html: string }]),
  ];

  it.each(all)('%s identifies the sender, as the Spam Act asks of every message', (_, render) => {
    const { html } = render();
    expect(html).toContain(MINUTE_SENDER.tradingName);
    expect(html).toContain(`ABN ${MINUTE_SENDER.abn}`);
    expect(html).toContain(`mailto:${MINUTE_SENDER.email}`);
  });

  it.each(all)('%s carries the stacked lockup with the trading name', (_, render) => {
    const { html } = render();
    expect(html).toContain('>Minute</td>');
    expect(html).toContain(`by ${MINUTE_SENDER.tradingName}`);
  });

  it.each(all)('%s uses none of the words the naming guide rules out', (_, render) => {
    // .claude/skills/bts-design/references/naming.md, "Words to avoid". The
    // information-only notice is passed in, so it is not checked here.
    const words = visibleWords(render());
    expect(words).not.toMatch(
      /\b(advice|advise|recommend\w*|should|best|top|leading|optimal|guarantee\w*|proven|edge|alpha|outperform\w*|crypto|coins?|BTS)\b/i,
    );
    expect(words).not.toContain('!');
  });
});

describe('weekly summary and daily alert', () => {
  it.each(subscriberEmails)('%s has a working unsubscribe link and the one-click headers', (_, render) => {
    const email = render();
    expect(email.html).toContain(`href="${UNSUB}"`);
    expect(email.text).toContain(`Unsubscribe: ${UNSUB}`);
    expect(email.headers['List-Unsubscribe']).toContain(`<${UNSUB}>`);
    expect(email.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  });

  it.each(subscriberEmails)('%s carries the information-only notice verbatim', (_, render) => {
    const email = render();
    expect(email.html).toContain(NOTICE);
    expect(email.text).toContain(NOTICE);
  });

  it('tags every Minute link with where the visit came from', () => {
    const w = weekly();
    for (const [, href] of w.html.matchAll(/href="(https:\/\/minute[^"]+)"/g)) {
      if (href === UNSUB) continue;
      expect(href).toContain('from=weekly');
    }
    for (const [, href] of alert().html.matchAll(/href="(https:\/\/minute[^"]+)"/g)) {
      if (href === UNSUB) continue;
      expect(href).toContain('from=alert');
    }
  });

  it('escapes headlines, which are generated text', () => {
    const w = weekly({ findings: [{ ...finding(1), headline: 'A <b>bold</b> & "quoted" claim' }] });
    expect(w.html).toContain('A &lt;b&gt;bold&lt;/b&gt; &amp; &quot;quoted&quot; claim');
    expect(w.html).not.toContain('<b>bold</b>');
  });

  it('refuses a link that is not http(s), rather than sending a dead button', () => {
    expect(() => weekly({ findings: [{ ...finding(1), url: 'javascript:alert(1)' }] })).toThrow();
  });
});

describe('weekly summary', () => {
  it('shows five headlines and counts the rest', () => {
    const w = weekly({ findings: [1, 2, 3, 4, 5, 6, 7].map((n) => finding(n)) });
    expect(w.html).toContain('Finding number 5');
    expect(w.html).not.toContain('Finding number 6');
    expect(w.html).toContain('And 2 more in Minute.');
    expect(w.html).toContain('7 findings this week.');
  });

  it('says a quiet week is quiet, and still reports what changed', () => {
    const w = weekly({ findings: [], signalChanges: 0, registerChanges: 2 });
    expect(w.html).toContain('A quiet week to 7 March');
    expect(w.html).toContain('Nothing cleared the materiality floor this week');
    expect(w.html).toContain('Register changes');
  });

  it('names the week in the subject and leads the preview with the first headline', () => {
    const w = weekly();
    expect(w.subject).toBe('Minute: the week to 7 March');
    expect(w.html).toMatch(/display:none[^>]*>Finding number 1/);
  });

  it('lists wallet changes only when there are some', () => {
    expect(weekly().html).not.toContain('Wallet changes');
    const w = weekly({ walletChanges: [{ headline: 'Key holders changed', url: `${ORIGIN}/register` }] });
    expect(w.html).toContain('Wallet changes');
    expect(w.html).toContain('Key holders changed');
  });
});

describe('daily alert', () => {
  it('uses the first finding as the subject', () => {
    expect(alert().subject).toBe('Finding number 1');
  });

  it('refuses to render a quiet day, because a quiet day sends nothing', () => {
    expect(() => alert([])).toThrow(/Quiet days send nothing/);
  });

  it('shows three headlines and counts the rest', () => {
    const a = alert([1, 2, 3, 4].map((n) => finding(n)));
    expect(a.html).toContain('Finding number 3');
    expect(a.html).not.toContain('Finding number 4');
    expect(a.html).toContain('And 1 more in today');
  });
});

describe('service emails', () => {
  it.each(serviceEmails)('%s has no unsubscribe link, because it is about a service in use', (_, render) => {
    const email = render();
    expect(email.html).not.toContain('Unsubscribe');
    expect(email.headers).toEqual({});
  });

  it('the invitation names the address it works for and the last day it works', () => {
    const i = invitation();
    expect(i.html).toContain('only for sam@example.com');
    expect(i.html).toContain('26 January 2027');
    expect(i.html).toContain(`href="${ORIGIN}/invite/token123"`);
    expect(i.text).toContain(`${ORIGIN}/invite/token123`);
  });

  it('the Service Statement notice says the gate will ask again', () => {
    const s = statement();
    expect(s.html).toContain('Version 1.1');
    expect(s.html).toContain('read and acknowledge');
  });
});

describe('tagEmailLink', () => {
  it('keeps an existing query and sets from', () => {
    expect(tagEmailLink(`${ORIGIN}/signals?kind=x`, 'weekly')).toBe(`${ORIGIN}/signals?kind=x&from=weekly`);
  });
});
