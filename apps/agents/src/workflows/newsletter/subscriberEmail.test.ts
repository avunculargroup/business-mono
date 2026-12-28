import { describe, it, expect, vi } from 'vitest';

vi.mock('@platform/db', () => ({ supabase: {} }));
vi.mock('../../lib/sendNewsDigest.js', () => ({
  deliverTeamEmail: vi.fn(),
  loadCompanyFooter: vi.fn(),
}));

const { assembleNewsletter } = await import('./assembly.js');
const { C } = await import('../../lib/emailLayout.js');
const {
  renderSubscriberEmail,
  issueBody,
  UNSUBSCRIBE_URL,
  DEFAULT_INFORMATION_NOTICE,
  FOOTER_LOGO_URL,
  MASTHEAD_BLOCK_URL,
  STORY_MARK_URL,
  editionDate,
} = await import(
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
    expect(body.startsWith('A quiet week, mostly.')).toBe(true);
    expect(body).toContain('## ETF flows turn');
    expect(body).toContain("See you next Tuesday.");
  });
});

describe('story headings', () => {
  it('stand out a step from the body in a reader\'s issue', () => {
    const email = renderSubscriberEmail(base);
    const heading = /<p style="([^"]*)">(<img [^>]*>)ETF flows turn<\/p>/.exec(email.html);
    expect(heading?.[1]).toContain('font-size:19px');
    expect(heading?.[1]).toContain('font-weight:600');
    // The still gold block beside it.
    expect(heading?.[2]).toContain(STORY_MARK_URL);
  });

  it('has gold dividers', () => {
    const email = renderSubscriberEmail(base);
    const rules = [...email.html.matchAll(/<hr style="([^"]*)"/g)].map((m) => m[1]);
    expect(rules.length).toBeGreaterThan(0);
    expect(rules.every((r) => r!.includes(`border-top:1px solid ${C.accent}`))).toBe(true);
  });
});

describe('issueBody — an issue saved with the old intro heading', () => {
  it('drops "From the team", keeping the intro', () => {
    const old = '# The Treasury Note — 26 December 2026\n*26 December 2026 | BTS*\n\n---\n\n## From the team\n\nA busy week.\n\n---\n\n## Story\n\nBody.';
    const body = issueBody(old);
    expect(body).not.toContain('From the team');
    expect(body.startsWith('A busy week.')).toBe(true);
    expect(body).toContain('## Story');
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

  it('opens with the masthead band: the turning block, the date, the name and the tagline', () => {
    const email = renderSubscriberEmail({ ...base, blockHeight: 929412 });
    const bandStart = email.html.indexOf('bgcolor="#1C1B18"');
    // The story title also appears earlier, in the hidden inbox preview line.
    const bodyStart = email.html.indexOf('A quiet week, mostly.', bandStart);
    expect(bandStart).toBeGreaterThan(-1);
    expect(bodyStart).toBeGreaterThan(bandStart);
    expect(email.html).not.toContain('/share/');
    const band = email.html.slice(bandStart, bodyStart);
    expect(band).toContain(`<img src="${MASTHEAD_BLOCK_URL}"`);
    expect(band).toContain('Block 929,412 · 5 January 2027');
    expect(band).toContain('The Treasury Note');
    expect(band).toContain('Bitcoin for Australian balance sheets');
    expect(email.text.split('\n')[0]).toBe('Block 929,412 · 5 January 2027');
  });

  it('shows the date alone when the block height is unknown', () => {
    const email = renderSubscriberEmail(base);
    expect(email.html).not.toContain('Block 0');
    expect(email.text.split('\n')[0]).toBe('5 January 2027');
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
    const band = email.html.slice(bandStart, email.html.indexOf('A quiet week, mostly.', bandStart));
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
