import type { ContentDetail } from '@platform/data';
import { createClient } from '@/lib/supabase/server';
import { hasImageSlot, loadImageSlotData } from '@/lib/content/imageSlot';
import { variantLabel } from '@/lib/content/accountOwner';
import { compareVariants } from '@/lib/content/stories';
import { ContentEditor, type EditorVariant } from './ContentEditor';
import { ImageSlot } from './ImageSlot';

interface DraftPaneProps {
  item: ContentDetail;
  /** Where a variant tab points, given its slug. */
  hrefFor: (slug: string) => string;
  /** Where to go once the draft is archived; omitted, the editor stays put. */
  afterArchiveHref?: string;
}

/** The draft and its siblings as tabs, in the inbox's variant order. */
export function editorVariants(item: ContentDetail, hrefFor: (slug: string) => string): EditorVariant[] {
  if (item.siblings.length === 0) return [];
  return [item, ...item.siblings]
    .sort(compareVariants)
    .map((v) => ({ slug: v.slug, label: variantLabel(v), href: hrefFor(v.slug) }));
}

/**
 * The draft editor with its image slot, as both `/content` (the inbox's right
 * pane) and `/content/[id]` (the page emails link to) render it.
 *
 * The slot needs a signed URL and the visual canon: storage and a singleton the
 * content read model does not carry, so it is loaded here, on the server. The
 * selected image is drawn in the editor's post card; the slot keeps the controls.
 */
export async function DraftPane({ item, hrefFor, afterArchiveHref }: DraftPaneProps) {
  const supabase = await createClient();
  // The signed-in founder decides which controls the editor renders; the
  // server actions and the database enforce the same rule again.
  const [{ data: { user } }, slot] = await Promise.all([
    supabase.auth.getUser(),
    hasImageSlot(item.type) ? loadImageSlotData(supabase, item.image, item.imageCandidates) : Promise.resolve(null),
  ]);

  return (
    <ContentEditor
      key={item.id}
      item={item}
      threadSegments={item.threadSegments}
      priorFeedback={item.priorFeedback}
      maxChars={item.maxChars}
      variants={editorVariants(item, hrefFor)}
      afterArchiveHref={afterArchiveHref}
      currentUserId={user?.id ?? null}
      imagePreview={slot?.image?.url ? { url: slot.image.url, alt: slot.image.altText ?? '' } : null}
      imageSlot={
        slot && (
          <ImageSlot
            contentItemId={item.id}
            image={slot.image}
            candidates={slot.candidates}
            request={item.latestImageRequest}
            canon={slot.canon}
            postCopy={[item.title, item.body].filter((v) => typeof v === 'string' && v.trim()).join('\n\n')}
            showPreview={false}
          />
        )
      }
    />
  );
}
