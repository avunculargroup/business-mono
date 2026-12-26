/**
 * Decode the HTML entities that leak into text lifted from markup: titles read
 * from a page's <title> or <h1>, feed fields, captions. Numeric entities
 * (`&#39;`, `&#x27;`) and the named ones that turn up in headlines are
 * handled. A double-encoded entity (`&amp;#39;`) resolves too, because the
 * decode runs again while it still changes something (at most three passes).
 * Unknown names are left as written.
 */
const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  sbquo: '‚',
  bdquo: '„',
  hellip: '…',
  middot: '·',
  bull: '•',
  laquo: '«',
  raquo: '»',
  copy: '©',
  reg: '®',
  trade: '™',
  euro: '€',
  pound: '£',
  yen: '¥',
  cent: '¢',
  deg: '°',
  times: '×',
  divide: '÷',
  plusmn: '±',
  minus: '−',
  percnt: '%',
  dollar: '$',
};

const ENTITY = /&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi;

function codePoint(n: number): string | null {
  if (!Number.isFinite(n) || n <= 0 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) return null;
  return String.fromCodePoint(n);
}

function decodeOnce(text: string): string {
  return text.replace(ENTITY, (whole, body: string) => {
    if (body[0] === '#') {
      const hex = body[1] === 'x' || body[1] === 'X';
      const char = codePoint(parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10));
      return char ?? whole;
    }
    return NAMED[body.toLowerCase()] ?? whole;
  });
}

export function decodeHtmlEntities(text: string): string {
  let current = text;
  for (let i = 0; i < 3; i++) {
    const next = decodeOnce(current);
    if (next === current) break;
    current = next;
  }
  return current.replace(/\u00a0/g, ' ');
}
