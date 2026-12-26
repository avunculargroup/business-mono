import { describe, expect, it } from 'vitest';

import { htmlTitle } from './html.js';

describe('htmlTitle', () => {
  it('decodes entities in the heading it picks', () => {
    expect(htmlTitle('<h1>Anthropic&#39;s Claude Goes From Crypto Threat to Crypto Researcher</h1>')).toBe(
      "Anthropic's Claude Goes From Crypto Threat to Crypto Researcher",
    );
  });

  it('decodes entities in the page title when there is no h1', () => {
    expect(htmlTitle('<title>S&amp;P 500 &mdash; outlook</title>')).toBe('S&P 500 — outlook');
  });

  it('keeps an encoded tag as text, not markup', () => {
    expect(htmlTitle('<h1>Why &lt;b&gt; matters</h1>')).toBe('Why <b> matters');
  });
});
