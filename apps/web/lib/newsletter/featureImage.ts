// The newsletter's feature image (28 Dec 2026). When an issue reaches review
// the agents list the pictures of the news items behind its stories on the run
// (newsletter_runs.feature_image_options, apps/agents/src/workflows/newsletter/
// featureImages.ts). The director picks one in HQ, which copies it into the
// public newsletter-images bucket and saves it as newsletter_runs.feature_image;
// the agents put it under the masthead when they make or update the Mailjet
// draft (subscriberEmail.ts, usableFeatureImage reads the same shape).
//
// An issue made before the agents listed pictures has no list, so HQ reads its
// pictures from the issue's own links instead (fallbackSources).

export interface FeatureImageOption {
  image_url: string;
  story_id: string;
  story_title: string;
  source_title: string | null;
  source_url: string | null;
  source_name: string | null;
}

export interface FeatureImage {
  /** Our copy, in the public newsletter-images bucket. */
  url: string;
  /** The picture it was copied from. */
  original_url: string;
  /** The publisher, for the credit line. */
  credit: string | null;
  /** The article the picture came from. */
  credit_url: string | null;
  story_title: string | null;
}

export const FEATURE_IMAGE_BUCKET = 'newsletter-images';
/** The bucket's own limit. */
export const MAX_FEATURE_IMAGE_BYTES = 5 * 1024 * 1024;

/** Pictures every mail app shows, by type, with the file ending for each. */
export const FEATURE_IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
};

function isHttps(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && url.hostname.includes('.');
  } catch {
    return false;
  }
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** The run's stored gallery, with anything malformed left out; null when it has none. */
export function readFeatureImageOptions(raw: unknown): FeatureImageOption[] | null {
  if (!Array.isArray(raw)) return null;
  return raw.flatMap((item): FeatureImageOption[] => {
    if (!item || typeof item !== 'object') return [];
    const o = item as Record<string, unknown>;
    if (!isHttps(o.image_url)) return [];
    return [
      {
        image_url: o.image_url,
        story_id: str(o.story_id) ?? '',
        story_title: str(o.story_title) ?? '',
        source_title: str(o.source_title),
        source_url: isHttps(o.source_url) ? o.source_url : null,
        source_name: str(o.source_name),
      },
    ];
  });
}

/** The picked picture, or null for none. */
export function readFeatureImage(raw: unknown): FeatureImage | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (!isHttps(o.url)) return null;
  return {
    url: o.url,
    original_url: isHttps(o.original_url) ? o.original_url : o.url,
    credit: str(o.credit),
    credit_url: isHttps(o.credit_url) ? o.credit_url : null,
    story_title: str(o.story_title),
  };
}

/**
 * The links under each story heading of an issue's markdown, in order: what a
 * gallery is built from when the run has no list. The intro and sign-off have
 * no story, so their links are left out.
 */
export function fallbackSources(markdown: string | null | undefined): Array<{ story_title: string; url: string }> {
  if (!markdown) return [];
  const out: Array<{ story_title: string; url: string }> = [];
  const seen = new Set<string>();
  let heading: string | null = null;
  for (const line of markdown.replace(/\r\n/g, '\n').split('\n')) {
    const h = line.match(/^##\s+(.+?)\s*$/);
    if (h) {
      heading = /^(That's it|From the team)/i.test(h[1]!) ? null : h[1]!;
      continue;
    }
    if (!heading) continue;
    for (const m of line.matchAll(/\[[^\]]*\]\((https:\/\/[^)\s]+)\)/g)) {
      const url = m[1]!;
      if (seen.has(url)) continue;
      seen.add(url);
      out.push({ story_title: heading, url });
    }
  }
  return out;
}

/** The gallery for an issue with no stored list, from its links and the news items they point at. */
export function fallbackOptions(
  sources: Array<{ story_title: string; url: string }>,
  rows: Array<{ url: string | null; title: string | null; image_url: string | null; source_name: string | null }>,
): FeatureImageOption[] {
  const byUrl = new Map(rows.filter((r) => r.url).map((r) => [r.url!, r]));
  const seen = new Set<string>();
  const options: FeatureImageOption[] = [];
  sources.forEach((source, i) => {
    const row = byUrl.get(source.url);
    if (!row || !isHttps(row.image_url) || seen.has(row.image_url)) return;
    seen.add(row.image_url);
    options.push({
      image_url: row.image_url,
      story_id: `link-${i}`,
      story_title: source.story_title,
      source_title: str(row.title),
      source_url: source.url,
      source_name: str(row.source_name),
    });
  });
  return options;
}

/** The publisher's name for the credit, else the article's site. */
export function creditFor(option: FeatureImageOption): string | null {
  if (option.source_name) return option.source_name;
  if (!option.source_url) return null;
  try {
    return new URL(option.source_url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

/** Whether a run's picture can still change: not sent, not scheduled, not discarded. */
export function featureImageLocked(run: {
  mailjet_sent_at?: string | null;
  mailjet_scheduled_for?: string | null;
  discarded_at?: string | null;
}): string | null {
  if (run.discarded_at) return 'This issue was discarded.';
  if (run.mailjet_sent_at) return 'This issue has been sent, so its picture stays as it is.';
  if (run.mailjet_scheduled_for) return 'This issue is scheduled. Cancel the schedule to change its picture.';
  return null;
}

/** The picture's real type from its first bytes, whatever its server calls it. */
export function sniffImageType(bytes: Uint8Array): 'image/jpeg' | 'image/png' | 'image/gif' | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes.length >= 4 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return 'image/gif';
  return null;
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * Download a picture from the gallery, to copy into our bucket. Only https,
 * at most 5 MB, and only a JPEG, PNG or GIF, which every mail app shows (WebP
 * doesn't show in Outlook). Never throws.
 */
export async function downloadFeatureImage(
  url: string,
  fetchImpl: FetchLike = fetch,
  timeoutMs = 10_000,
): Promise<{ bytes: Uint8Array; type: string; ext: string } | { error: string }> {
  if (!isHttps(url)) return { error: "That picture's address isn't one HQ can use." };
  let res: Response;
  try {
    res = await fetchImpl(url, {
      cache: 'no-store',
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { Accept: 'image/jpeg,image/png,image/gif;q=0.9,*/*;q=0.1' },
    });
  } catch {
    return { error: "The publisher's site didn't send the picture. Try another." };
  }
  if (!res.ok) return { error: "The publisher's site didn't send the picture. Try another." };
  if (res.url && !isHttps(res.url)) return { error: "That picture's address isn't one HQ can use." };
  const length = Number(res.headers.get('content-length') ?? 0);
  if (length > MAX_FEATURE_IMAGE_BYTES) return { error: 'That picture is over 5 MB. Try another.' };
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength > MAX_FEATURE_IMAGE_BYTES) return { error: 'That picture is over 5 MB. Try another.' };
  const type = sniffImageType(bytes);
  if (!type) return { error: "That picture is in a format some mail apps can't show. Try another." };
  return { bytes, type, ext: FEATURE_IMAGE_TYPES[type]! };
}
