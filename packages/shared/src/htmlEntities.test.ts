import { describe, expect, it } from 'vitest';

import { decodeHtmlEntities } from './htmlEntities.js';

describe('decodeHtmlEntities', () => {
  it('decodes numeric entities, decimal and hex', () => {
    expect(decodeHtmlEntities('Anthropic&#39;s Claude')).toBe("Anthropic's Claude");
    expect(decodeHtmlEntities('Anthropic&#039;s Claude')).toBe("Anthropic's Claude");
    expect(decodeHtmlEntities('It&#x27;s here')).toBe("It's here");
  });

  it('decodes the named entities headlines carry', () => {
    expect(decodeHtmlEntities('S&amp;P 500 &mdash; a record &ndash; again')).toBe('S&P 500 — a record – again');
    expect(decodeHtmlEntities('&ldquo;Hold&rdquo; &hellip;')).toBe('“Hold” …');
  });

  it('resolves a double-encoded entity', () => {
    expect(decodeHtmlEntities('Anthropic&amp;#39;s Claude')).toBe("Anthropic's Claude");
    expect(decodeHtmlEntities('AT&amp;amp;T')).toBe('AT&T');
  });

  it('turns no-break spaces into plain spaces', () => {
    expect(decodeHtmlEntities('Bitcoin&nbsp;ETF')).toBe('Bitcoin ETF');
  });

  it('leaves unknown names, bad numbers and plain ampersands alone', () => {
    expect(decodeHtmlEntities('&notathing; &#0; Q&A')).toBe('&notathing; &#0; Q&A');
  });
});
