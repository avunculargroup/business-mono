import Parser from 'rss-parser';

const FEED_TIMEOUT_MS = 20_000;

// rss-parser's default User-Agent gets a 403 from Cloudflare-fronted feeds
// (e.g. bitcoinmagazine.com), which treat it as a bot. A browser-like UA is
// served normally by the large majority of feeds.
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const FEED_ACCEPT =
  'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.7';

// Some publishers answer a browser User-Agent on their feed address with a web
// page and keep the XML for feed readers. news.com.au's content-feeds URLs did
// this in Dec 2026 (an HTML page titled "Latest news finance"), so for those
// hosts the scan says plainly that it is a feed reader.
const FEED_READER_UA = 'BTS-FeedReader/1.0 (RSS reader)';
const FEED_READER_UA_HOSTS = new Set(['news.com.au', 'www.news.com.au']);

export function userAgentFor(feedUrl: string): string {
  try {
    return FEED_READER_UA_HOSTS.has(new URL(feedUrl).hostname.toLowerCase()) ? FEED_READER_UA : BROWSER_UA;
  } catch {
    return BROWSER_UA;
  }
}

const parser = new Parser();

// Stream the body, decoding as we go but aborting the moment the byte count
// crosses maxBytes, so an oversized response (e.g. a podcast transcript tag that
// points at a multi-hundred-MB file or a full HTML page) never gets fully
// buffered. Buffering it then running regex .replace() passes over it is exactly
// what OOM-kills the ingestion routine. The Content-Length header is checked
// first as a cheap early-out; missing/lying headers are caught by the running
// tally. Falls back to res.text() when the runtime gives no readable stream.
async function readTextCapped(res: Response, maxBytes: number): Promise<string> {
  const declared = Number(res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error(`response too large (${declared} bytes > ${maxBytes} byte cap)`);
  }
  if (!res.body) return await res.text();

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        throw new Error(`response exceeded ${maxBytes} byte cap`);
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    // Stops the download on the oversized-throw path; a no-op once fully read.
    await reader.cancel().catch(() => {});
  }
}

export async function fetchText(
  url: string,
  headers: Record<string, string>,
  maxBytes?: number,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FEED_TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers, redirect: 'follow', signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return maxBytes === undefined ? await res.text() : await readTextCapped(res, maxBytes);
  } finally {
    clearTimeout(timer);
  }
}

// Fetch and parse an RSS/Atom feed. We fetch the XML ourselves (rather than
// rss-parser's parseURL) so we control the request: a browser User-Agent gets
// past UA-based bot blocks, and on failure we retry through Jina Reader, which
// fetches from its own infrastructure and so bypasses datacenter-IP / Cloudflare
// blocks the direct request can't. The XML is handed to rss-parser via
// parseString. X-Return-Format: html keeps Jina's response as raw markup so the
// feed XML survives for the parser.
// One pause before retrying a direct fetch that failed below HTTP.
const NETWORK_RETRY_DELAY_MS = 1_000;

// A direct fetch that never got an HTTP response ("fetch failed": a reset,
// DNS or TLS blip) is retried once before Jina. Bitcoin Magazine's anchor.fm
// feed failed that way on 3 days in 8 in Dec 2026, and Jina then refused it
// with a 422, so the source was lost for the day. An HTTP status is a real
// answer from the server and goes straight to Jina as before.
async function fetchDirect(feedUrl: string): Promise<string> {
  const headers = { 'User-Agent': userAgentFor(feedUrl), Accept: FEED_ACCEPT };
  try {
    return await fetchText(feedUrl, headers);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('HTTP ')) throw err;
    await new Promise((resolve) => setTimeout(resolve, NETWORK_RETRY_DELAY_MS));
    return await fetchText(feedUrl, headers);
  }
}

// A fetch that "succeeds" can still hand back a web page rather than a feed:
// a site's 404 page, a "trial expired" notice, or Jina's render of the page
// the direct fetch was refused with. rss-parser then fails with a bare sax
// error ("Unexpected close tag, Line: 11") that says nothing about why. In
// Dec 2026 six sources had failed this way since they were added: four feed
// addresses had moved or died, one rss.app trial had expired, one YouTube
// channel id no longer existed. Checking for a feed root element first turns
// those into "not a feed" with the response's opening text, and a direct
// response that isn't a feed still gets the Jina retry.
const FEED_ROOT_RE = /<(?:rss|feed|rdf:RDF)[\s>]/i;
const RESPONSE_START_CHARS = 160;

export function responseStart(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, RESPONSE_START_CHARS);
}

function assertFeedDocument(text: string): string {
  if (!FEED_ROOT_RE.test(text)) {
    throw new Error(`not a feed, starts: "${responseStart(text)}"`);
  }
  return text;
}

type FeedXml = { xml: string; via: 'direct' | 'jina' };

async function fetchFeedXml(feedUrl: string): Promise<FeedXml> {
  try {
    return { xml: assertFeedDocument(await fetchDirect(feedUrl)), via: 'direct' };
  } catch (directErr) {
    try {
      const xml = await fetchText(`https://r.jina.ai/${encodeURIComponent(feedUrl)}`, {
        'User-Agent': 'Mozilla/5.0 (compatible; BTSResearcher/1.0)',
        'X-Return-Format': 'html',
      });
      return { xml: assertFeedDocument(xml), via: 'jina' };
    } catch (proxyErr) {
      const direct = directErr instanceof Error ? directErr.message : String(directErr);
      const proxy = proxyErr instanceof Error ? proxyErr.message : String(proxyErr);
      throw new Error(`direct fetch failed (${direct}); Jina Reader fallback failed (${proxy})`);
    }
  }
}

// A bare "&" in text (an unescaped query string or "S&P") is the one
// malformation real feeds commonly ship, and strict XML rejects the whole
// document for it. Escape it outside CDATA sections, where "&" is literal.
const BARE_AMP_RE = /&(?![A-Za-z][A-Za-z0-9]*;|#\d+;|#x[0-9A-Fa-f]+;)/g;

export function escapeBareAmpersands(xml: string): string {
  return xml
    .split(/(<!\[CDATA\[[\s\S]*?\]\]>)/)
    .map((part, i) => (i % 2 === 1 ? part : part.replace(BARE_AMP_RE, '&amp;')))
    .join('');
}

// Parse, retrying once with bare ampersands escaped. A failure names the path
// that delivered the document and its opening text, so the stored last_error
// shows what came back rather than only the parser's line and column.
async function parseFeedXml<R>(parse: (xml: string) => Promise<R>, { xml, via }: FeedXml): Promise<R> {
  try {
    return await parse(xml);
  } catch (err) {
    const repaired = escapeBareAmpersands(xml);
    if (repaired !== xml) {
      try {
        return await parse(repaired);
      } catch {
        // Fall through to report the original parse error.
      }
    }
    const reason = (err instanceof Error ? err.message : String(err)).replace(/\s+/g, ' ').trim();
    throw new Error(`feed did not parse via ${via} (${reason}), starts: "${responseStart(xml)}"`);
  }
}

export async function fetchFeed(feedUrl: string): Promise<Parser.Output<Record<string, unknown>>> {
  return parseFeedXml((xml) => parser.parseString(xml), await fetchFeedXml(feedUrl));
}

// Podcast feeds carry tags the default parser drops: the Podcasting 2.0
// <podcast:transcript> element (often repeated for multiple formats/languages),
// <itunes:duration>, season/episode numbers, and artwork. A parser configured
// with these customFields surfaces them on each item. keepArray:true on
// transcript preserves every <podcast:transcript> entry so the waterfall can
// pick the best format/language.
const podcastParser = new Parser<
  Record<string, unknown>,
  Record<string, unknown>
>({
  customFields: {
    // rss-parser's runtime accepts [from, to] mapping tuples for feed fields
    // (same copyFromXML as items), but its typings only allow plain field names.
    feed: [['itunes:image', 'itunesImage'] as unknown as string],
    item: [
      ['podcast:transcript', 'podcastTranscripts', { keepArray: true }],
      ['itunes:duration', 'itunesDuration'],
      ['itunes:season', 'itunesSeason'],
      ['itunes:episode', 'itunesEpisode'],
      ['itunes:image', 'itunesImage'],
    ],
  },
});

export async function fetchPodcastFeed(
  feedUrl: string,
): Promise<Parser.Output<Record<string, unknown>>> {
  return parseFeedXml((xml) => podcastParser.parseString(xml), await fetchFeedXml(feedUrl));
}
