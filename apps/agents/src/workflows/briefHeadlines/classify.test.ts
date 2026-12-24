import { describe, expect, it } from 'vitest';
import { CLASSIFICATION_UNAVAILABLE, buildClassifyPrompt, verdictsByIndex } from './classify.js';

describe('verdictsByIndex', () => {
  it('publishes neutral titles and withholds the rest', () => {
    const result = verdictsByIndex(
      {
        verdicts: [
          { index: 0, compliance_class: 'neutral', notes: '' },
          { index: 1, compliance_class: 'valuation_adjacent', notes: 'predicts price direction' },
        ],
      },
      2,
    );
    expect(result.map((r) => r.verdict)).toEqual(['neutral', 'withheld']);
    expect(result[1]!.complianceClass).toBe('valuation_adjacent');
  });

  it('withholds a title Lex skipped', () => {
    const result = verdictsByIndex({ verdicts: [{ index: 0, compliance_class: 'neutral' }] }, 2);
    expect(result[1]).toEqual({ complianceClass: null, notes: CLASSIFICATION_UNAVAILABLE, verdict: 'withheld', site: null });
  });

  it('ignores out-of-range and repeated indices', () => {
    const result = verdictsByIndex(
      {
        verdicts: [
          { index: 5, compliance_class: 'neutral' },
          { index: 0, compliance_class: 'advice_adjacent', notes: 'says buy' },
          { index: 0, compliance_class: 'neutral' },
        ],
      },
      1,
    );
    expect(result[0]!.verdict).toBe('withheld');
  });

  it('fails closed on a malformed answer', () => {
    expect(verdictsByIndex({ nonsense: true }, 2).every((r) => r.verdict === 'withheld')).toBe(true);
    expect(verdictsByIndex(null, 1)[0]!.notes).toBe(CLASSIFICATION_UNAVAILABLE);
  });
});

describe('buildClassifyPrompt', () => {
  it('numbers each title with its publisher', () => {
    const prompt = buildClassifyPrompt([{ title: 'Central bank holds', publisher: 'Example' }]);
    expect(prompt).toContain('0. "Central bank holds" (Example)');
  });
});

describe('new sites', () => {
  it('asks Lex to judge a new site, but not a platform', () => {
    const prompt = buildClassifyPrompt([
      { title: 'IMF cuts its forecast', publisher: '', newSite: { host: 'imf.org', platform: false } },
      { title: 'A post about bitcoin', publisher: '', newSite: { host: 'linkedin.com', platform: true } },
    ]);
    expect(prompt).toContain('0. "IMF cuts its forecast" (imf.org) [new site]');
    expect(prompt).toContain('1. "A post about bitcoin" (linkedin.com) [new site, a platform anyone can post on]');
    expect(prompt).toContain('site_suggestion');
  });

  it('leaves the site question out when every site is vetted', () => {
    expect(buildClassifyPrompt([{ title: 'Central bank holds', publisher: 'Example' }])).not.toContain('site_suggestion');
  });

  it('carries Lex’s view of the site through', () => {
    const [v] = verdictsByIndex(
      {
        verdicts: [
          { index: 0, compliance_class: 'neutral', site_suggestion: 'approve', site_name: ' IMF ', site_reason: 'The International Monetary Fund.' },
        ],
      },
      1,
    );
    expect(v!.site).toEqual({ suggestion: 'approve', name: 'IMF', reason: 'The International Monetary Fund.' });
  });
});
