import { describe, expect, it } from 'vitest';
import { renderVetEmail } from './email.js';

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
