import type { ContentDetail } from '@platform/data';
import { createClient } from '@/lib/supabase/server';
import { hasImageSlot, loadImageSlotData } from '@/lib/content/imageSlot';
import { ContentEditor } from './ContentEditor';
import { ImageSlot } from './ImageSlot';

interface DraftPaneProps {
  item: ContentDetail;
  /** Where the draft's variant tabs and post-archive navigation point. */
  hrefFor?: (slug: string) => string;
  /** Where to go once the draft is archived; omitted, the editor stays put. */
  afterArchiveHref?: string;
}

/**
 * The draft editor with its image slot, as both `/content` (the inbox's right
 * pane) and `/content/[id]` (the page emails link to) render it.
 *
 * The slot needs a signed URL and the visual canon: storage and a singleton the
 * content read model does not carry, so it is loaded here, on the server.
 */
export async function DraftPane({ item }: DraftPaneProps) {
  const slot = hasImageSlot(item.type)
    ? await loadImageSlotData(await createClient(), item.image, item.imageCandidates)
    : null;

  return (
    <ContentEditor
      key={item.id}
      item={item}
      threadSegments={item.threadSegments}
      priorFeedback={item.priorFeedback}
      maxChars={item.maxChars}
      imageSlot={
        slot && (
          <ImageSlot
            contentItemId={item.id}
            image={slot.image}
            candidates={slot.candidates}
            request={item.latestImageRequest}
            canon={slot.canon}
            postCopy={[item.title, item.body].filter((v) => typeof v === 'string' && v.trim()).join('\n\n')}
          />
        )
      }
    />
  );
}
