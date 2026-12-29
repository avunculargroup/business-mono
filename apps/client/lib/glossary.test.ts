import { describe, expect, it } from 'vitest';
import type { GlossaryTerm } from '@platform/data';
import { aliasPattern, glossaryTermsFor } from './glossary';

function term(slug: string, name: string, aliases: string[], metricKeys: string[] = []): GlossaryTerm {
  return { slug, term: name, category: 'bitcoin', summary: '', aliases, metricKeys };
}

const TERMS = [
  term('consumer-price-index', 'Consumer price index (CPI)', ['CPI', 'inflation'], ['macro:us_cpi']),
  term('mayer-multiple', 'Mayer Multiple', ['Mayer Multiple'], ['mayer_multiple']),
  term('quantum-resistant-cryptography', 'Quantum-resistant cryptography', ['quantum', 'post-quantum']),
];

describe('aliasPattern', () => {
  it('matches a lowercase alias in any case, as a whole word', () => {
    expect(aliasPattern('quantum').test('Quantum computers and bitcoin')).toBe(true);
    expect(aliasPattern('quantum').test('A quantum-resistant address')).toBe(true);
    expect(aliasPattern('quantum').test('quantumly')).toBe(false);
  });

  it('matches an alias with no lowercase letter in its exact case only', () => {
    expect(aliasPattern('CPI').test('US CPI rose in November')).toBe(true);
    expect(aliasPattern('CPI').test('the cpi-adjusted figure')).toBe(false);
    expect(aliasPattern('M2').test('M2 grew')).toBe(true);
    expect(aliasPattern('M2').test('AM2 chip')).toBe(false);
  });

  it('treats an alias as text, not as a pattern', () => {
    expect(aliasPattern('S&P 500').test('The S&P 500 closed higher')).toBe(true);
    expect(aliasPattern('a.b').test('axb')).toBe(false);
  });
});

describe('glossaryTermsFor', () => {
  it('links a finding to its entry by metric key, whatever its sentence says', () => {
    const chips = glossaryTermsFor(TERMS, {
      texts: ['A trend measure closed below 1.0'],
      metricKeys: ['mayer_multiple', undefined],
    });
    expect(chips).toEqual([{ slug: 'mayer-multiple', term: 'Mayer Multiple' }]);
  });

  it('links headlines by alias, each term once, in the given order', () => {
    const chips = glossaryTermsFor(TERMS, {
      texts: [
        'Researchers publish a post-quantum signature proposal',
        'US CPI rose 0.3% in November',
        'Quantum computing firm raises funds',
      ],
    });
    expect(chips.map((chip) => chip.slug)).toEqual([
      'consumer-price-index',
      'quantum-resistant-cryptography',
    ]);
  });

  it('adds slugs matched elsewhere, such as a story summary, in the given order and once', () => {
    const chips = glossaryTermsFor(TERMS, {
      texts: ['Quantum computing firm raises funds'],
      slugs: ['mayer-multiple', 'quantum-resistant-cryptography', 'not-a-published-term'],
    });
    expect(chips.map((chip) => chip.slug)).toEqual(['mayer-multiple', 'quantum-resistant-cryptography']);
  });

  it('links nothing for a section with no text and no keys', () => {
    expect(glossaryTermsFor(TERMS, {})).toEqual([]);
    expect(glossaryTermsFor(TERMS, { texts: ['', '  '] })).toEqual([]);
  });
});
