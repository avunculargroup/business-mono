import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  deliverTeamEmail: vi.fn(),
  loadCompanyFooter: vi.fn(),
  maybeSingle: vi.fn(),
}));

vi.mock('@platform/db', () => ({
  supabase: {
    from: () => {
      const builder: Record<string, unknown> = {
        select: () => builder,
        eq: () => builder,
        maybeSingle: h.maybeSingle,
      };
      return builder;
    },
  },
}));

vi.mock('../../lib/sendNewsDigest.js', () => ({
  deliverTeamEmail: h.deliverTeamEmail,
  loadCompanyFooter: h.loadCompanyFooter,
}));

const { renderGateEmail, draftToHtml, sendGateEmail } = await import('./gateEmail.js');

const company = { name: 'Bitcoin Treasury Solutions', abn: '82 683 088 173' };

const gate1Message = [
  'Newsletter draft — story selection',
  '',
  "I've found 3 candidate stories from the past week.",
  'Here are my top picks — reply to approve, swap, or adjust:',
  '',
  '1. Strategy buys more',
  '   Angle for it',
  '',
  'Reply "go" to approve, or tell me what to change.',
  '(e.g. "swap 3 for B" or "drop story 2, add more on regulation")',
].join('\n');

describe('renderGateEmail', () => {
  it('asks for the story picks in HQ rather than by Signal reply', () => {
    const { subject, html, text } = renderGateEmail({
      kind: 'topics',
      message: gate1Message,
      webAppUrl: 'https://hq.example/',
      company,
    });

    expect(subject).toBe("Newsletter: pick this week's stories");
    expect(text).toContain('Approve them, or ask for a swap, in HQ.');
    expect(text).not.toContain('Reply "go"');
    expect(text).toContain('Review the stories in HQ: https://hq.example/content?item=newsletter-review');
    expect(html).toContain('href="https://hq.example/content?item=newsletter-review"');
    expect(html).toContain('Newsletter draft — story selection');
  });

  it('shows the draft under the message at the draft step', () => {
    const { html, text } = renderGateEmail({
      kind: 'draft',
      message: 'Newsletter ready for review\n\n1 stories | ~250 words',
      draftMarkdown: '# BTS Weekly Briefing\n\n## Story one\n\nBody of story one.',
      company,
    });

    expect(html).toContain('Story one');
    expect(html).toContain('Body of story one.');
    expect(text).toContain('# BTS Weekly Briefing');
  });

  it('leaves the draft out at the story-pick step', () => {
    const { html } = renderGateEmail({
      kind: 'topics',
      message: gate1Message,
      draftMarkdown: '# Should not show',
      company,
    });

    expect(html).not.toContain('Should not show');
  });

  it('omits the button rather than inventing a host when the app url is not set', () => {
    const { html } = renderGateEmail({ kind: 'topics', message: gate1Message, company });

    expect(html).not.toContain('/content');
  });

  it('puts a one-line message under the subject as its heading', () => {
    const { html, text } = renderGateEmail({
      kind: 'failed',
      message: "I hit a problem putting the newsletter together and couldn't finish it.",
      company,
    });

    expect(text.split('\n')[0]).toBe("Newsletter: the run didn't finish");
    expect(html).toContain('I hit a problem putting the newsletter together');
  });

  it('escapes the message', () => {
    const { html } = renderGateEmail({
      kind: 'topics',
      message: 'Heading\n\nA & <B>',
      company,
    });

    expect(html).toContain('A &amp; &lt;B&gt;');
    expect(html).not.toContain('<B>');
  });
});

describe('draftToHtml', () => {
  it('renders headings, rules, emphasis and safe links', () => {
    const html = draftToHtml(
      '# Title\n\n*20 December 2026 | BTS*\n\n---\n\n## Story\n\nSee [the filing](https://sec.example/f) and **this**.',
    );

    expect(html).toContain('Title');
    expect(html).toContain('<em>20 December 2026 | BTS</em>');
    expect(html).toContain('<hr');
    expect(html).toContain('<a href="https://sec.example/f"');
    expect(html).toContain('<strong>this</strong>');
  });

  it('never turns a non-http link into a link', () => {
    const html = draftToHtml('Click [here](javascript:alert(1))');

    expect(html).not.toContain('href=');
  });
});

describe('sendGateEmail', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.loadCompanyFooter.mockResolvedValue(company);
    h.deliverTeamEmail.mockResolvedValue({ configured: true, attempted: 1, sent: 1, failed: 0 });
  });

  it('sends to the team member whose Signal number the run notifies', async () => {
    h.maybeSingle.mockResolvedValueOnce({ data: { id: 'u1' }, error: null });

    await sendGateEmail({
      runId: 'run-1',
      signalNumber: '+61400000000',
      kind: 'topics',
      message: gate1Message,
    });

    expect(h.deliverTeamEmail).toHaveBeenCalledWith(
      { id: 'run-1', title: "Newsletter: pick this week's stories" },
      expect.objectContaining({ subject: "Newsletter: pick this week's stories" }),
      { recipientIds: ['u1'] },
    );
  });

  it('falls back to the whole team when no approver is known', async () => {
    await sendGateEmail({ runId: 'run-2', signalNumber: null, kind: 'no_stories', message: 'x\n\ny' });

    expect(h.deliverTeamEmail).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      undefined,
    );
  });

  it('never throws, so email can never fail run handling', async () => {
    h.loadCompanyFooter.mockRejectedValueOnce(new Error('db down'));

    await expect(
      sendGateEmail({ runId: 'run-3', signalNumber: null, kind: 'failed', message: 'x' }),
    ).resolves.toBeUndefined();
  });
});
