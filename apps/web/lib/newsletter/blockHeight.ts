// The Treasury Block's masthead shows the Bitcoin block height beside the date
// ("Block 929,412 · 29 December 2026"). The agents set it when they make or
// update the draft (apps/agents/src/workflows/newsletter/subscriberEmail.ts,
// blockLabel); HQ sets it again just before it sends or schedules, so the
// number is the one the issue goes out at. Best-effort throughout: if the
// height can't be read or the label isn't found, the draft goes as it is.

import { call, type FetchLike, type MailjetKeys } from './mailjetCampaign';

const TIP_URL = 'https://mempool.space/api/blocks/tip/height';
// Bitcoin's target: one block every ten minutes.
const BLOCK_MS = 10 * 60 * 1000;

/** The chain tip now, or null. */
export async function fetchTipHeight(fetchImpl: FetchLike = fetch, timeoutMs = 4000): Promise<number | null> {
  try {
    const res = await fetchImpl(TIP_URL, { cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    const n = Number((await res.text()).trim());
    return Number.isInteger(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

/** The height expected at a later time: the tip plus one block per ten minutes. */
export function heightAt(tip: number, at: Date, now: Date = new Date()): number {
  const ahead = Math.max(0, at.getTime() - now.getTime());
  return tip + Math.round(ahead / BLOCK_MS);
}

/** "Block 929,412", as the agents write it. */
export function blockLabel(height: number): string {
  return `Block ${Math.round(height).toLocaleString('en-AU')}`;
}

const LABEL = /Block [\d,]+(?= · )/;

/** The text with its first block label set to this height; unchanged if it has none. */
export function stampLabel(text: string, height: number): string {
  return text.replace(LABEL, blockLabel(height));
}

/**
 * Set the draft's block label to the height it goes out at. For a schedule,
 * the height expected then. Returns whether the draft changed.
 */
export async function stampBlockHeight(
  keys: MailjetKeys,
  draftId: string,
  at: Date | null,
  fetchImpl: FetchLike = fetch,
): Promise<boolean> {
  if (!/^\d+$/.test(draftId)) return false;
  try {
    const tip = await fetchTipHeight(fetchImpl);
    if (tip === null) return false;
    const height = at ? heightAt(tip, at) : tip;
    const path = `/campaigndraft/${draftId}/detailcontent`;
    const content = (await call(keys, 'GET', path, undefined, fetchImpl)) as {
      Data?: Array<{ 'Html-part'?: string; 'Text-part'?: string; Headers?: unknown; MJMLContent?: unknown }>;
    };
    const current = content.Data?.[0];
    const html = current?.['Html-part'] ?? '';
    const text = current?.['Text-part'] ?? '';
    const nextHtml = stampLabel(html, height);
    const nextText = stampLabel(text, height);
    if (nextHtml === html && nextText === text) return false;
    await call(
      keys,
      'POST',
      path,
      { Headers: current?.Headers ?? {}, 'Html-part': nextHtml, 'Text-part': nextText, MJMLContent: '' },
      fetchImpl,
    );
    return true;
  } catch {
    return false;
  }
}
