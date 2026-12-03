'use server';

import { revalidatePath } from 'next/cache';
import type { Json } from '@platform/db';
import { createClient } from '@/lib/supabase/server';
import { getAuthedClient } from '@/lib/action';
import { getDefaultSlideContent, type DeckRow, type DeckSlideRow } from '@/lib/decks/schema';
import type { SlideType } from '@platform/shared';
import { humanizeError } from '@/lib/errors';
import { idColumn } from '@/lib/utils';

const ORG_ID = 'bts';

// ──────────────────────────────────────────────────────────
// Read
// ──────────────────────────────────────────────────────────

export async function getDecks(): Promise<DeckRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('decks')
    .select('*')
    .eq('org_id', ORG_ID)
    .order('updated_at', { ascending: false });
  if (error) throw new Error(humanizeError(error));
  return data ?? [];
}

export async function getDeck(id: string): Promise<DeckRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('decks')
    .select('*')
    .eq(idColumn(id), id)
    .single();
  if (error) return null;
  return data;
}

export async function getDeckWithSlides(
  id: string,
): Promise<{ deck: DeckRow; slides: DeckSlideRow[] } | null> {
  const supabase = await createClient();
  const { data: deck, error } = await supabase
    .from('decks')
    .select('*')
    .eq(idColumn(id), id)
    .single();
  if (error || !deck) return null;
  // Slides key off the resolved deck UUID (the route param may be a slug).
  const slidesRes = await supabase
    .from('deck_slides')
    .select('*')
    .eq('deck_id', deck.id)
    .order('order_index', { ascending: true });
  // content_json is a jsonb column typed loosely as Json — assert the object
  // shape DeckSlideRow uses.
  const slides: DeckSlideRow[] = (slidesRes.data ?? []).map((s) => ({
    ...s,
    content_json: (s.content_json ?? {}) as Record<string, unknown>,
  }));
  return { deck, slides };
}

// ──────────────────────────────────────────────────────────
// Write
// ──────────────────────────────────────────────────────────

export async function createDeck(
  title: string,
): Promise<{ error: string } | { success: true; id: string }> {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };
  const { supabase, user } = auth;

  const { data, error } = await supabase
    .from('decks')
    .insert({ org_id: ORG_ID, title: title.trim(), created_by: user.id, updated_by: user.id })
    .select('id')
    .single();

  if (error) return { error: humanizeError(error) };
  revalidatePath('/decks');
  return { success: true, id: data.id };
}

export async function updateDeckMeta(
  deckId: string,
  patch: Partial<Pick<DeckRow, 'title' | 'status' | 'theme_id' | 'aspect_ratio'>>,
): Promise<{ error: string } | { success: true }> {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };
  const { supabase, user } = auth;

  const { error } = await supabase
    .from('decks')
    .update({ ...patch, updated_by: user.id })
    .eq('id', deckId);

  if (error) return { error: humanizeError(error) };
  revalidatePath(`/decks/${deckId}/edit`);
  revalidatePath('/decks');
  return { success: true };
}

export async function deleteDeck(
  deckId: string,
): Promise<{ error: string } | { success: true }> {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };
  const { supabase } = auth;
  const { error } = await supabase.from('decks').delete().eq('id', deckId);
  if (error) return { error: humanizeError(error) };
  revalidatePath('/decks');
  return { success: true };
}

// ──────────────────────────────────────────────────────────
// Slides
// ──────────────────────────────────────────────────────────

export async function addSlide(
  deckId: string,
  type: SlideType,
  insertAfterIndex?: number,
): Promise<{ error: string } | { success: true; slide: DeckSlideRow }> {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };
  const { supabase } = auth;

  // Determine order_index: append at end, or insert after given index
  const { data: existing } = await supabase
    .from('deck_slides')
    .select('order_index')
    .eq('deck_id', deckId)
    .order('order_index', { ascending: false })
    .limit(1);

  const maxIndex = (existing?.[0]?.order_index ?? -1) as number;
  const orderIndex = insertAfterIndex !== undefined ? insertAfterIndex + 1 : maxIndex + 1;

  const defaultSlide = getDefaultSlideContent(type);

  const { data, error } = await supabase
    .from('deck_slides')
    .insert({
      deck_id: deckId,
      type,
      order_index: orderIndex,
      content_json: defaultSlide.content as NonNullable<Json>,
    })
    .select('*')
    .single();

  if (error) return { error: humanizeError(error) };
  revalidatePath(`/decks/${deckId}/edit`);
  return { success: true, slide: { ...data, content_json: (data.content_json ?? {}) as Record<string, unknown> } };
}

export async function updateSlide(
  deckId: string,
  slideId: string,
  contentPatch: Record<string, unknown>,
): Promise<{ error: string } | { success: true }> {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };
  const { supabase } = auth;

  // Fetch current content and merge patch
  const { data: current, error: fetchErr } = await supabase
    .from('deck_slides')
    .select('content_json')
    .eq('id', slideId)
    .single();

  if (fetchErr) return { error: humanizeError(fetchErr) };

  const merged = { ...((current?.content_json ?? {}) as Record<string, unknown>), ...contentPatch };

  const { error } = await supabase
    .from('deck_slides')
    .update({ content_json: merged as NonNullable<Json> })
    .eq('id', slideId)
    .eq('deck_id', deckId);

  if (error) return { error: humanizeError(error) };
  revalidatePath(`/decks/${deckId}/edit`);
  return { success: true };
}

export async function reorderSlides(
  deckId: string,
  orderedSlideIds: string[],
): Promise<{ error: string } | { success: true }> {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };
  const { supabase } = auth;

  const updates = orderedSlideIds.map((id, index) =>
    supabase
      .from('deck_slides')
      .update({ order_index: index })
      .eq('id', id)
      .eq('deck_id', deckId),
  );

  const results = await Promise.all(updates);
  const firstError = results.find((r) => r.error);
  if (firstError?.error) return { error: humanizeError(firstError.error) };

  revalidatePath(`/decks/${deckId}/edit`);
  return { success: true };
}

export async function duplicateSlide(
  deckId: string,
  slideId: string,
): Promise<{ error: string } | { success: true; id: string }> {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };
  const { supabase } = auth;

  const { data: slide, error: fetchErr } = await supabase
    .from('deck_slides')
    .select('*')
    .eq('id', slideId)
    .single();

  if (fetchErr || !slide) return { error: fetchErr?.message ?? 'Slide not found' };

  const { data, error } = await supabase
    .from('deck_slides')
    .insert({
      deck_id: deckId,
      type: slide.type,
      order_index: slide.order_index + 1,
      content_json: slide.content_json,
      notes: slide.notes,
    })
    .select('id')
    .single();

  if (error) return { error: humanizeError(error) };
  revalidatePath(`/decks/${deckId}/edit`);
  return { success: true, id: data.id };
}

export async function deleteSlide(
  deckId: string,
  slideId: string,
): Promise<{ error: string } | { success: true }> {
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };
  const { supabase } = auth;
  const { error } = await supabase
    .from('deck_slides')
    .delete()
    .eq('id', slideId)
    .eq('deck_id', deckId);
  if (error) return { error: humanizeError(error) };
  revalidatePath(`/decks/${deckId}/edit`);
  return { success: true };
}
