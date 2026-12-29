import { describe, expect, it } from 'vitest';
import { renderEditionEmail, renderVetEmail } from './email.js';

const company = { name: 'Bitcoin Treasury Solutions' };

describe('renderVetEmail', () => {
  it('names the one site in the subject and links to the vetting list', () => {
    const email = renderVetEmail(
      { editionDate: '2026-12-24', sites: [{ host: 'imf.org', platform: false, suggestion: 'approve', titles: ['IMF cuts its growth forecast'] }] },
      company,
      'https://hq.example.com/',
    );

    expect(email.subject).toBe('1 new site to vet: imf.org');
    expect(email.text).toContain('imf.org (Lex suggests approving):\n- IMF cuts its growth forecast');
    expect(email.text).toContain('Vet in HQ: https://hq.example.com/news/daily');
    expect(email.html).toContain('href="https://hq.example.com/news/daily"');
  });

  it('counts several sites and escapes their story titles', () => {
    const email = renderVetEmail(
      {
        editionDate: '2026-12-24',
        sites: [
          { host: 'brookings.edu', platform: false, suggestion: null, titles: ['Rates & <the> outlook'] },
          { host: 'linkedin.com', platform: true, suggestion: null, titles: ['One', 'Two'] },
        ],
      },
      company,
    );

    expect(email.subject).toBe('2 new sites to vet for Brief headlines');
    expect(email.html).toContain('Rates &amp; &lt;the&gt; outlook');
    expect(email.text).toContain('linkedin.com (platform: vet the story):');
    expect(email.html).not.toContain('Vet in HQ</a>');
  });
});

describe('renderEditionEmail with no model credit', () => {
  it('says Lex did not run, and what to do', () => {
    const email = renderEditionEmail(
      {
        editionDate: '2026-12-30',
        reviewMode: true,
        status: 'pending',
        ready: [],
        withheld: [{ title: 'RBA holds', publisher: 'Reuters', complianceClass: null, notes: 'Not checked: the model ran out of credit' }],
        dropped: [{ title: 'A top-up', eligibility: 'eligible', notes: 'Left out: no model credit to check it' }],
        toVet: [],
        noCredit: true,
      },
      company,
      'https://hq.example.com',
    );

    expect(email.subject).toBe('Brief headlines for Wed, 30 Dec: not checked, the model ran out of credit');
    expect(email.text).toContain('press Run Lex again in HQ');
    expect(email.text).toContain('Waiting for you, unchecked:\n- RBA holds (Reuters)');
    expect(email.text).toContain('- A top-up: left out, no model credit to check it');
  });
});
