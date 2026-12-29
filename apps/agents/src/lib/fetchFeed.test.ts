import { describe, it, expect, afterEach, vi } from 'vitest';
import { escapeBareAmpersands, fetchFeed, fetchPodcastFeed, fetchText, userAgentFor } from './fetchFeed.js';

const RSS =
  '<?xml version="1.0"?><rss version="2.0"><channel><title>T</title>' +
  '<item><title>Hello</title><link>https://example.com/1</link></item></channel></rss>';

function response(body: string, ok = true, status = 200): Response {
  return { ok, status, text: async () => body } as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('fetchFeed', () => {
  it('fetches directly with a browser User-Agent and parses the feed', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(RSS));
    vi.stubGlobal('fetch', fetchMock);

    const feed = await fetchFeed('https://bitcoinmagazine.com/feed');

    expect(feed.items?.[0]?.title).toBe('Hello');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://bitcoinmagazine.com/feed');
    expect((init.headers as Record<string, string>)['User-Agent']).toContain('Mozilla/5.0');
  });

  it('falls back to Jina Reader when the direct fetch is blocked', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response('Forbidden', false, 403))
      .mockResolvedValueOnce(response(RSS));
    vi.stubGlobal('fetch', fetchMock);

    const feed = await fetchFeed('https://bitcoinmagazine.com/feed');

    expect(feed.items?.[0]?.link).toBe('https://example.com/1');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toContain('r.jina.ai');
  });

  it('retries the direct fetch once after a network error before trying Jina', async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(response(RSS));
    vi.stubGlobal('fetch', fetchMock);

    const pending = fetchFeed('https://anchor.fm/s/abc/podcast/rss');
    await vi.runAllTimersAsync();
    const feed = await pending;
    vi.useRealTimers();

    expect(feed.items?.[0]?.title).toBe('Hello');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      'https://anchor.fm/s/abc/podcast/rss',
      'https://anchor.fm/s/abc/podcast/rss',
    ]);
  });

  it('does not retry the direct fetch on an HTTP error status', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response('Forbidden', false, 403))
      .mockResolvedValueOnce(response(RSS));
    vi.stubGlobal('fetch', fetchMock);

    await fetchFeed('https://bitcoinmagazine.com/feed');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toContain('r.jina.ai');
  });

  it('throws a combined error when both the direct fetch and Jina fail', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response('Forbidden', false, 403))
      .mockResolvedValueOnce(response('Bad Gateway', false, 502));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchFeed('https://x.com/feed')).rejects.toThrow(
      /direct fetch failed.*Jina Reader fallback failed/,
    );
  });
});

// The shapes the failing Dec 2026 sources actually came back as: a site's
// 404 page, an rss.app "trial expired" notice, and a podcast host's show page.
const HTML_404 =
  '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>404 - Page not found</title></head>' +
  '<body><h1>Page not found</h1></body></html>';

describe('fetchFeed: responses that are not feeds', () => {
  it('reports the HTTP status and the page Jina returned when the feed address is dead', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response(HTML_404, false, 404))
      .mockResolvedValueOnce(response(HTML_404));
    vi.stubGlobal('fetch', fetchMock);

    const err = await fetchFeed('https://unchained.com/blog/feed/').catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toContain('direct fetch failed (HTTP 404)');
    expect((err as Error).message).toContain('Jina Reader fallback failed (not a feed, starts: "<!DOCTYPE html>');
    expect((err as Error).message).toContain('Page not found');
  });

  it('tries Jina when the direct fetch returns a page instead of a feed', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response(HTML_404))
      .mockResolvedValueOnce(response(RSS));
    vi.stubGlobal('fetch', fetchMock);

    const feed = await fetchFeed('https://example.com/feed');
    expect(feed.items?.[0]?.title).toBe('Hello');
    expect(fetchMock.mock.calls[1][0]).toContain('r.jina.ai');
  });

  it('treats a plain-text notice as not a feed', async () => {
    const notice = 'Trial expired. Please upgrade your plan.';
    const fetchMock = vi.fn().mockResolvedValue(response(notice));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchFeed('https://rss.app/feeds/abc.xml')).rejects.toThrow(
      /direct fetch failed \(not a feed, starts: "Trial expired\. Please upgrade your plan\."\)/,
    );
  });

  it('accepts a podcast feed that opens with an xml-stylesheet instruction', async () => {
    const xml =
      '<?xml-stylesheet type="text/xsl" href="xslsheet"?>\n<rss version="2.0"><channel><title>Show</title>' +
      '<item><title>Ep 1</title><guid>g1</guid></item></channel></rss>';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(xml)));

    const feed = await fetchPodcastFeed('https://serve.podhome.fm/rss/abc');
    expect(feed.items?.[0]?.title).toBe('Ep 1');
  });
});

describe('fetchFeed: tolerant parsing', () => {
  it('parses a feed with a bare ampersand in its text', async () => {
    const xml =
      '<?xml version="1.0"?><rss version="2.0"><channel><title>T</title>' +
      '<item><title>S&P 500 slips</title><link>https://example.com/a?x=1&y=2</link></item></channel></rss>';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(xml)));

    const feed = await fetchFeed('https://example.com/feed');
    expect(feed.items?.[0]?.title).toBe('S&P 500 slips');
    expect(feed.items?.[0]?.link).toBe('https://example.com/a?x=1&y=2');
  });

  it('names the path and the response start when a feed still does not parse', async () => {
    const xml = '<?xml version="1.0"?><rss version="2.0"><channel><title>T</title><item></channel></rss>';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(xml)));

    await expect(fetchFeed('https://example.com/feed')).rejects.toThrow(
      /^feed did not parse via direct \(.+\), starts: "<\?xml version="1\.0"\?><rss/,
    );
  });
});

describe('userAgentFor', () => {
  it('identifies as a feed reader to news.com.au', () => {
    expect(userAgentFor('https://www.news.com.au/content-feeds/latest-news-finance/')).toBe(
      'BTS-FeedReader/1.0 (RSS reader)',
    );
    expect(userAgentFor('https://news.com.au/feed')).toBe('BTS-FeedReader/1.0 (RSS reader)');
  });

  it('keeps the browser User-Agent everywhere else', () => {
    expect(userAgentFor('https://bitcoinmagazine.com/feed')).toContain('Mozilla/5.0');
    expect(userAgentFor('https://notnews.com.au.example.com/feed')).toContain('Mozilla/5.0');
    expect(userAgentFor('not a url')).toContain('Mozilla/5.0');
  });

  it('sends the feed-reader User-Agent on the direct fetch for news.com.au', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(RSS));
    vi.stubGlobal('fetch', fetchMock);

    await fetchFeed('https://www.news.com.au/content-feeds/latest-news-finance/');
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)['User-Agent']).toBe('BTS-FeedReader/1.0 (RSS reader)');
  });
});

describe('escapeBareAmpersands', () => {
  it('escapes bare ampersands and leaves entities alone', () => {
    expect(escapeBareAmpersands('<t>A & B &amp; C &#38; D &#x26; E &nbsp;</t>')).toBe(
      '<t>A &amp; B &amp; C &#38; D &#x26; E &nbsp;</t>',
    );
  });

  it('leaves CDATA sections untouched', () => {
    const xml = '<t>a & b</t><d><![CDATA[<p>x & y</p>]]></d>';
    expect(escapeBareAmpersands(xml)).toBe('<t>a &amp; b</t><d><![CDATA[<p>x & y</p>]]></d>');
  });
});

// A streaming Response whose body yields `chunkCount` chunks of `chunkBytes`
// each, with an optional Content-Length header. `track` records whether the
// stream was cancelled so we can assert the download is actually stopped early.
function streamingResponse(
  chunkBytes: number,
  chunkCount: number,
  contentLength: string | null,
  track: { cancelled: boolean },
): Response {
  let emitted = 0;
  const body = {
    getReader() {
      return {
        async read() {
          if (emitted >= chunkCount) return { done: true, value: undefined };
          emitted += 1;
          return { done: false, value: new Uint8Array(chunkBytes) };
        },
        async cancel() {
          track.cancelled = true;
        },
      };
    },
  };
  return {
    ok: true,
    status: 200,
    headers: { get: (k: string) => (k.toLowerCase() === 'content-length' ? contentLength : null) },
    body,
    text: async () => 'x'.repeat(chunkBytes * chunkCount),
  } as unknown as Response;
}

describe('fetchText byte cap', () => {
  it('returns the body when no cap is given (existing callers unchanged)', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response('hello world'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchText('https://x/t.vtt', {})).resolves.toBe('hello world');
  });

  it('streams and returns a body that fits under the cap', async () => {
    const track = { cancelled: false };
    const fetchMock = vi.fn().mockResolvedValue(streamingResponse(100, 3, '300', track));
    vi.stubGlobal('fetch', fetchMock);

    const out = await fetchText('https://x/t.vtt', {}, 1000);
    expect(out.length).toBe(300);
  });

  it('rejects early on an oversized Content-Length without reading the body', async () => {
    const track = { cancelled: false };
    const fetchMock = vi.fn().mockResolvedValue(streamingResponse(100, 3, '999999', track));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchText('https://x/t.vtt', {}, 1000)).rejects.toThrow(/too large/);
  });

  it('aborts mid-stream when the running byte tally exceeds the cap', async () => {
    const track = { cancelled: false };
    // No Content-Length, 100 chunks of 50 bytes = 5000 bytes total, cap 200.
    const fetchMock = vi.fn().mockResolvedValue(streamingResponse(50, 100, null, track));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchText('https://x/t.vtt', {}, 200)).rejects.toThrow(/byte cap/);
    expect(track.cancelled).toBe(true);
  });
});
