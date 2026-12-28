import { describe, expect, it } from 'vitest';
import {
  creditFor,
  downloadFeatureImage,
  fallbackOptions,
  fallbackSources,
  featureImageLocked,
  readFeatureImage,
  readFeatureImageOptions,
  sniffImageType,
} from './featureImage';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);

const issue = `# The Treasury Block — 26 December 2026
*26 December 2026 | BTS*

A busy week, with [a link in the intro](https://example.com/intro).

---

## Strategy buys more bitcoin

Body.

*Further reading:* [The Block](https://theblock.co/a) · [SMH](https://smh.com.au/b)

---

## Treasury firms trade below their holdings

Body with [a link](https://bitcoinmagazine.com/c) and [The Block again](https://theblock.co/a).

---

## That's it for this week

[Reply](https://btreasury.com.au/contact)
`;

describe('fallbackSources', () => {
  it("takes each story's links in order, once each, and skips the intro and sign-off", () => {
    expect(fallbackSources(issue)).toEqual([
      { story_title: 'Strategy buys more bitcoin', url: 'https://theblock.co/a' },
      { story_title: 'Strategy buys more bitcoin', url: 'https://smh.com.au/b' },
      { story_title: 'Treasury firms trade below their holdings', url: 'https://bitcoinmagazine.com/c' },
    ]);
  });
  it('is empty with no issue', () => {
    expect(fallbackSources(null)).toEqual([]);
  });
});

describe('fallbackOptions', () => {
  it('keeps the links whose news item has a picture, each picture once', () => {
    const options = fallbackOptions(fallbackSources(issue), [
      { url: 'https://theblock.co/a', title: 'Strategy buys', image_url: 'https://cdn.theblock.co/a.jpg', source_name: 'The Block' },
      { url: 'https://smh.com.au/b', title: 'RBA', image_url: 'https://cdn.theblock.co/a.jpg', source_name: 'SMH' },
      { url: 'https://bitcoinmagazine.com/c', title: 'Firms', image_url: 'http://insecure.example/c.jpg', source_name: null },
    ]);
    expect(options).toEqual([
      {
        image_url: 'https://cdn.theblock.co/a.jpg',
        story_id: 'link-0',
        story_title: 'Strategy buys more bitcoin',
        source_title: 'Strategy buys',
        source_url: 'https://theblock.co/a',
        source_name: 'The Block',
      },
    ]);
  });
});

describe('readFeatureImageOptions and readFeatureImage', () => {
  it('drops anything malformed and keeps https only', () => {
    expect(readFeatureImageOptions(null)).toBeNull();
    expect(
      readFeatureImageOptions([
        { image_url: 'https://a.example/1.jpg', story_id: 's1', story_title: 'One', source_url: 'javascript:x' },
        { image_url: 'http://a.example/2.jpg' },
        'junk',
      ]),
    ).toEqual([
      { image_url: 'https://a.example/1.jpg', story_id: 's1', story_title: 'One', source_title: null, source_url: null, source_name: null },
    ]);
    expect(readFeatureImage({ url: 'http://x.example/a.jpg' })).toBeNull();
    expect(readFeatureImage({ url: 'https://x.example/a.jpg', credit: 'The Block' })).toEqual({
      url: 'https://x.example/a.jpg',
      original_url: 'https://x.example/a.jpg',
      credit: 'The Block',
      credit_url: null,
      story_title: null,
    });
  });
});

describe('creditFor', () => {
  it("names the publisher, else the article's site", () => {
    const base = { image_url: 'https://a.example/1.jpg', story_id: 's', story_title: 'S', source_title: null };
    expect(creditFor({ ...base, source_url: 'https://www.theblock.co/a', source_name: 'The Block' })).toBe('The Block');
    expect(creditFor({ ...base, source_url: 'https://www.theblock.co/a', source_name: null })).toBe('theblock.co');
    expect(creditFor({ ...base, source_url: null, source_name: null })).toBeNull();
  });
});

describe('featureImageLocked', () => {
  it('locks a sent, scheduled or discarded issue', () => {
    expect(featureImageLocked({})).toBeNull();
    expect(featureImageLocked({ mailjet_sent_at: '2026-12-29T00:00:00Z' })).toMatch(/sent/);
    expect(featureImageLocked({ mailjet_scheduled_for: '2026-12-29T00:00:00Z' })).toMatch(/scheduled/);
    expect(featureImageLocked({ discarded_at: '2026-12-29T00:00:00Z' })).toMatch(/discarded/);
  });
});

describe('sniffImageType', () => {
  it('knows JPEG, PNG and GIF by their first bytes', () => {
    expect(sniffImageType(JPEG)).toBe('image/jpeg');
    expect(sniffImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe('image/png');
    expect(sniffImageType(new Uint8Array([0x47, 0x49, 0x46, 0x38]))).toBe('image/gif');
    expect(sniffImageType(WEBP)).toBeNull();
  });
});

describe('downloadFeatureImage', () => {
  const respond = (bytes: Uint8Array, init: ResponseInit = {}) => async () => new Response(bytes.slice().buffer as ArrayBuffer, init);

  it('takes a JPEG whatever its server calls it', async () => {
    const result = await downloadFeatureImage(
      'https://cdn.example.com/a',
      respond(JPEG, { headers: { 'content-type': 'application/octet-stream' } }),
    );
    expect(result).toMatchObject({ type: 'image/jpeg', ext: 'jpg' });
  });

  it("turns down WebP, which Outlook doesn't show", async () => {
    expect(await downloadFeatureImage('https://cdn.example.com/a.webp', respond(WEBP))).toEqual({
      error: "That picture is in a format some mail apps can't show. Try another.",
    });
  });

  it('turns down a picture over 5 MB, a failed fetch and a non-https address', async () => {
    const big = await downloadFeatureImage(
      'https://cdn.example.com/a',
      respond(JPEG, { headers: { 'content-length': String(6 * 1024 * 1024) } }),
    );
    expect(big).toEqual({ error: 'That picture is over 5 MB. Try another.' });
    expect(await downloadFeatureImage('https://cdn.example.com/a', respond(JPEG, { status: 404 }))).toHaveProperty('error');
    expect(
      await downloadFeatureImage('https://cdn.example.com/a', async () => {
        throw new Error('network');
      }),
    ).toHaveProperty('error');
    expect(await downloadFeatureImage('http://cdn.example.com/a', respond(JPEG))).toEqual({
      error: "That picture's address isn't one HQ can use.",
    });
  });
});
