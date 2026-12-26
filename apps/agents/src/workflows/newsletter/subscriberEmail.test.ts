import { describe, it, expect, vi } from 'vitest';

vi.mock('@platform/db', () => ({ supabase: {} }));
vi.mock('../../lib/sendNewsDigest.js', () => ({
  deliverTeamEmail: vi.fn(),
  loadCompanyFooter: vi.fn(),
}));

const { assembleNewsletter } = await import('./assembly.js');
const { renderSubscriberEmail, issueBody, UNSUBSCRIBE_URL, DEFAULT_INFORMATION_NOTICE, FOOTER_LOGO_URL, editionDate } = await import(
  './subscriberEmail.js'
);

const company = {
  name: 'Bitcoin Treasury Solutions',
  abn: '82 683 088 173',
  website: 'https://www.btreasury.com.au',
};

const markdown = assembleNewsletter({
  title: 'The Treasury Note — 5 January 2027',
  date: new Date('2027-01-05T00:00:00+11:00'),
  intro: 'A quiet week, mostly.',
  outro: 'See you next Tuesday.',
  stories: [
    {
      story_id: 's1',
      title: 'ETF flows turn',
      body: 'Money went back into the funds.',
      word_count: 6,
      review: { overall_score: 8 },
    },
  ] as never,
  company: { trading_name: 'Bitcoin Treasury Solutions', abn: '82 683 088 173' },
  links: { s1: [{ title: 'Reuters', url: 'https://www.reuters.com/a' }] },
  tagline: 'Bitcoin for Australian balance sheets',
});

const base = {
  title: 'The Treasury Note — 5 January 2027',
  markdown,
  publicationName: 'The Treasury Note',
  tagline: 'Bitcoin for Australian balance sheets',
  company,
};

describe('issueBody', () => {
  it('drops the title, the date line and the trailing footer lines', () => {
    const body = issueBody(markdown);
    expect(body).not.toMatch(/^# /m);
    expect(body).not.toContain('ABN 82 683 088 173');
    expect(body.startsWith('## From the team')).toBe(true);
    expect(body).toContain('## ETF flows turn');
    expect(body).toContain("See you next Tuesday.");
  });
});

describe('renderSubscriberEmail', () => {
  it('carries the name, tagline, stories and links', () => {
    const email = renderSubscriberEmail(base);
    expect(email.subject).toBe('The Treasury Note — 5 January 2027');
    expect(email.html).toContain('The Treasury Note');
    expect(email.html).toContain('Bitcoin for Australian balance sheets');
    expect(email.html).toContain('ETF flows turn');
    expect(email.html).toContain('href="https://www.reuters.com/a"');
    expect(email.text).toContain('Reuters (https://www.reuters.com/a)');
  });

  it('opens with the masthead band: the date, the name and the tagline, no icon', () => {
    const email = renderSubscriberEmail(base);
    const bandStart = email.html.indexOf('bgcolor="#1C1B18"');
    // The story title also appears earlier, in the hidden inbox preview line.
    const bodyStart = email.html.indexOf('From the team', bandStart);
    expect(bandStart).toBeGreaterThan(-1);
    expect(bodyStart).toBeGreaterThan(bandStart);
    expect(email.html).not.toContain('/share/');
    const band = email.html.slice(bandStart, bodyStart);
    expect(band).toContain('5 January 2027');
    expect(band).toContain('The Treasury Note');
    expect(band).toContain('Bitcoin for Australian balance sheets');
    expect(band).not.toContain('<img');
  });

  it('ends with the BTS logo and the company name in the footer', () => {
    const email = renderSubscriberEmail(base);
    const logoAt = email.html.indexOf(`src="${FOOTER_LOGO_URL}"`);
    expect(logoAt).toBeGreaterThan(email.html.indexOf('Unsubscribe'));
    expect(email.html.slice(logoAt)).toContain(base.company.name);
  });

  it('leaves the rule and tagline out of the band when there is no tagline', () => {
    const email = renderSubscriberEmail({ ...base, tagline: null });
    const bandStart = email.html.indexOf('bgcolor="#1C1B18"');
    const band = email.html.slice(bandStart, email.html.indexOf('From the team', bandStart));
    expect(band).toContain('The Treasury Note');
    expect(band).not.toContain('font-style:italic');
  });

  it('reads the issue date from the title', () => {
    expect(editionDate('The Treasury Note — 26 December 2026')).toBe('26 December 2026');
    expect(editionDate('The Treasury Note')).toBeNull();
  });

  it('always has an unsubscribe link, the reason, the sender and the notice', () => {
    const email = renderSubscriberEmail(base);
    expect(email.html).toContain(`href='${UNSUBSCRIBE_URL}'`);
    expect(email.html).not.toContain('UNSUB_LINK');
    expect(email.text).toContain(`Unsubscribe: ${UNSUBSCRIBE_URL}`);
    expect(email.html).toContain('signed up for it at www.btreasury.com.au');
    expect(email.html).toContain('ABN 82 683 088 173');
    expect(email.html).toContain(DEFAULT_INFORMATION_NOTICE);
    expect(email.text).toContain(DEFAULT_INFORMATION_NOTICE);
  });

  it('uses the active notice verbatim when there is one', () => {
    const email = renderSubscriberEmail({ ...base, notice: 'Factual information only.' });
    expect(email.text).toContain('Factual information only.');
    expect(email.text).not.toContain(DEFAULT_INFORMATION_NOTICE);
  });

  it('leaves the From BTS slot out unless it has text and a web link', () => {
    expect(renderSubscriberEmail(base).html).not.toContain('From BTS');
    expect(
      renderSubscriberEmail({ ...base, fromBts: { text: 'Hi', url: 'javascript:alert(1)' } }).html,
    ).not.toContain('From BTS');
    const email = renderSubscriberEmail({
      ...base,
      fromBts: { text: 'Minute tracks bitcoin for your board.', url: 'https://minute.example/', label: 'See Minute' },
    });
    expect(email.html).toContain('From BTS');
    expect(email.html).toContain('Minute tracks bitcoin for your board.');
    expect(email.html).toContain('href="https://minute.example/"');
    expect(email.text).toContain('See Minute: https://minute.example/');
  });
});
