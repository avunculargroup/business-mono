'use server';

import { createHash } from 'crypto';
import { revalidatePath } from 'next/cache';
import type { Json } from '@platform/db';
import { getAuthedClient } from '@/lib/action';
import { humanizeError } from '@/lib/errors';
import {
  FEATURE_IMAGE_BUCKET,
  creditFor,
  downloadFeatureImage,
  fallbackOptions,
  fallbackSources,
  featureImageLocked,
  readFeatureImage,
  readFeatureImageOptions,
  type FeatureImage,
  type FeatureImageOption,
} from '@/lib/newsletter/featureImage';

// The newsletter's feature image: the gallery for an issue, and the director's
// pick from it (lib/newsletter/featureImage.ts says how the parts fit).
// Picking copies the picture into our bucket and saves it on the run. It
// changes nothing in Mailjet: a draft already there takes it when the director
// presses "Update with the latest design".

type Result<T extends object = object> = ({ success: true } & T) | { error: string };

export interface FeatureImageGallery {
  options: FeatureImageOption[];
  picked: FeatureImage | null;
  /** Why the picture can't change now, or null. */
  locked: string | null;
}

async function readGallery(workflowRunId: string) {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error } as const;
  const { supabase } = auth;
  const { data: run, error } = await supabase
    .from('newsletter_runs')
    .select(
      'feature_image_options, feature_image, content_item_id, gate_draft_markdown, mailjet_sent_at, mailjet_scheduled_for, discarded_at',
    )
    .eq('workflow_run_id', workflowRunId)
    .maybeSingle();
  if (error) return { error: humanizeError(error) } as const;
  if (!run) return { error: 'That newsletter run no longer exists.' } as const;

  let options = readFeatureImageOptions(run.feature_image_options);
  if (options === null) {
    // An issue from before the agents listed pictures: read them from its links.
    let markdown = run.gate_draft_markdown as string | null;
    if (run.content_item_id) {
      const { data: item } = await supabase.from('content_items').select('body').eq('id', run.content_item_id).maybeSingle();
      markdown = (item?.body as string | null) ?? markdown;
    }
    const sources = fallbackSources(markdown);
    const urls = sources.map((s) => s.url);
    const { data: rows } = urls.length
      ? await supabase.from('news_items').select('url, title, image_url, source_name').in('url', urls).not('image_url', 'is', null)
      : { data: [] };
    options = fallbackOptions(sources, (rows ?? []) as never);
  }
  return { supabase, run, gallery: { options, picked: readFeatureImage(run.feature_image), locked: featureImageLocked(run) } } as const;
}

export async function loadFeatureImages(workflowRunId: string): Promise<Result<{ gallery: FeatureImageGallery }>> {
  const ctx = await readGallery(workflowRunId);
  if ('error' in ctx) return { error: ctx.error as string };
  return { success: true, gallery: ctx.gallery };
}

/** Pick a picture from the issue's gallery, or none (imageUrl null). */
export async function pickFeatureImage(
  workflowRunId: string,
  imageUrl: string | null,
): Promise<Result<{ picked: FeatureImage | null }>> {
  const ctx = await readGallery(workflowRunId);
  if ('error' in ctx) return { error: ctx.error as string };
  const { supabase, gallery } = ctx;
  if (gallery.locked) return { error: gallery.locked };

  let picked: FeatureImage | null = null;
  if (imageUrl !== null) {
    // Only a picture from this issue's own gallery.
    const option = gallery.options.find((o) => o.image_url === imageUrl);
    if (!option) return { error: "That picture isn't one of this issue's. Refresh the page and pick again." };
    const file = await downloadFeatureImage(option.image_url);
    if ('error' in file) return { error: file.error };
    const hash = createHash('sha256').update(file.bytes).digest('hex').slice(0, 32);
    const path = `${workflowRunId}/${hash}.${file.ext}`;
    const { error: uploadError } = await supabase.storage
      .from(FEATURE_IMAGE_BUCKET)
      .upload(path, file.bytes, { contentType: file.type, upsert: true });
    if (uploadError) return { error: humanizeError(uploadError) };
    const { data: publicUrl } = supabase.storage.from(FEATURE_IMAGE_BUCKET).getPublicUrl(path);
    picked = {
      url: publicUrl.publicUrl,
      original_url: option.image_url,
      credit: creditFor(option),
      credit_url: option.source_url,
      story_title: option.story_title || null,
    };
  }

  const { error } = await supabase
    .from('newsletter_runs')
    .update({ feature_image: picked as unknown as Json | null })
    .eq('workflow_run_id', workflowRunId)
    // Not if it was sent or scheduled since it was read.
    .is('mailjet_sent_at', null)
    .is('mailjet_scheduled_for', null);
  if (error) return { error: humanizeError(error) };
  revalidatePath('/content');
  return { success: true, picked };
}
