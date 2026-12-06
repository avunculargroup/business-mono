'use server';

import { createClient } from '@/lib/supabase/server';
import { getAuthedClient } from '@/lib/action';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { humanizeError } from '@/lib/errors';
import { parseForm } from '@/lib/forms';
import { createSupabaseRepositories, resolveReadContext } from '@platform/data-supabase';
import { canActOn, ownerRefusal } from '@/lib/content/ownership';

// The insight pipeline reuses content_items filtered to type='linkedin'.
// This action file handles the pipeline-specific fields (pain_point_id, score, research_links)
// in addition to the standard content fields.
//
// The board moves an item only between idea and draft. Scheduling is the
// owner's sign-off and happens on /content (scheduleContent / markContentPosted),
// so a pipeline action never sets scheduled or published.

const pipelineSchema = z.object({
  title:         z.string().min(1, 'Title is required'),
  body:          z.string().optional(),
  status:        z.enum(['idea', 'draft']).default('idea'),
  pain_point_id: z.string().uuid().optional().or(z.literal('')),
  score:         z.coerce.number().int().min(0).max(100).optional().or(z.literal('')),
  topic_tags:    z.string().optional(),
  research_links: z.string().optional(), // JSON array
  scheduled_for: z.string().optional(),
  assigned_to:   z.string().uuid().optional().or(z.literal('')),
});

type Supabase = Extract<Awaited<ReturnType<typeof getAuthedClient>>, { ok: true }>['supabase'];

/**
 * The refusal for changing an existing pipeline item, or null. The same rules
 * as the content inbox: only the owner (or anyone, on a shared item) may change
 * it, and a stage move is only ever between idea and draft.
 */
async function refuseChange(supabase: Supabase, userId: string, id: string, movesStage: boolean): Promise<string | null> {
  const { content } = createSupabaseRepositories(supabase, { kind: 'team', userId });
  const guard = await content.getEditGuard(resolveReadContext(), id);
  if (!guard) return 'That item could not be found.';
  if (!canActOn({ ownerId: guard.ownerTeamMemberId, userId })) return ownerRefusal(guard.ownerName);
  if (movesStage && guard.status !== 'idea' && guard.status !== 'draft') {
    return 'This post is scheduled or posted. Change it from Content.';
  }
  return null;
}

function parseTags(raw: string | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((t) => typeof t === 'string' && t.trim()) : [];
  } catch {
    return raw.split(',').map((t) => t.trim()).filter(Boolean);
  }
}

function parseResearchLinks(raw: string | undefined): Array<{ url: string; title: string; note?: string }> {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function createPipelineItem(formData: FormData) {
  const parsed = parseForm(pipelineSchema, formData);
  if (!parsed.ok) return { error: parsed.error };

  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };
  const { supabase, user } = auth;
  const data = parsed.data;

  const { error } = await supabase.from('content_items').insert({
    title:          data.title,
    type:           'linkedin',
    body:           data.body || null,
    status:         data.status,
    topic_tags:     parseTags(data.topic_tags),
    scheduled_for:  data.scheduled_for || null,
    assigned_to:    data.assigned_to || null,
    created_by:     user.id,
    pain_point_id:  data.pain_point_id || null,
    score:          data.score === '' || data.score === undefined ? null : Number(data.score),
    research_links: parseResearchLinks(data.research_links),
  });

  if (error) return { error: humanizeError(error) };

  revalidatePath('/discovery/pipeline');
  revalidatePath('/content');
  return { success: true };
}

export async function updatePipelineItem(id: string, formData: FormData) {
  const parsed = parseForm(pipelineSchema.partial(), formData);
  if (!parsed.ok) return { error: parsed.error };

  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };
  const { supabase, user } = auth;
  const refusal = await refuseChange(supabase, user.id, id, parsed.data.status !== undefined);
  if (refusal) return { error: refusal };
  const updateData: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(parsed.data)) {
    if (value === undefined) continue;
    if (key === 'topic_tags')     { updateData[key] = parseTags(value as string); continue; }
    if (key === 'research_links') { updateData[key] = parseResearchLinks(value as string); continue; }
    if (key === 'score')          { updateData[key] = value === '' ? null : Number(value); continue; }
    updateData[key] = value === '' ? null : value;
  }

  const { error } = await supabase.from('content_items').update(updateData).eq('id', id);
  if (error) return { error: humanizeError(error) };

  revalidatePath('/discovery/pipeline');
  revalidatePath('/content');
  return { success: true };
}

export async function movePipelineItem(id: string, status: string) {
  if (status !== 'idea' && status !== 'draft') {
    return { error: 'Schedule or mark the post as posted from Content.' };
  }
  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };
  const { supabase, user } = auth;
  const refusal = await refuseChange(supabase, user.id, id, true);
  if (refusal) return { error: refusal };
  const { error } = await supabase
    .from('content_items')
    .update({ status })
    .eq('id', id);

  if (error) return { error: humanizeError(error) };

  revalidatePath('/discovery/pipeline');
  return { success: true };
}

export async function getPipelineItems() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('content_items')
    .select('*, pain_points(id, content, interview_id)')
    .eq('type', 'linkedin')
    .neq('status', 'archived')
    .order('created_at', { ascending: false });

  if (error) throw new Error(humanizeError(error));
  // Normalise for the board's row type: title null → ''; research_links is a
  // jsonb column typed loosely as Json — assert the link-array shape.
  return (data ?? []).map((row) => ({
    ...row,
    title: row.title ?? '',
    research_links: row.research_links as Array<{ url: string; title: string; note?: string }> | null,
  }));
}

export async function overrideValidation(id: string, validated: boolean, reason: string) {
  if (!reason.trim()) return { error: 'Reason is required for manual override.' };

  const auth = await getAuthedClient();
  if (!auth.ok) return { error: auth.error };
  const { supabase, user } = auth;

  const { error } = await supabase
    .from('content_items')
    .update({ validated })
    .eq('id', id);

  if (error) return { error: humanizeError(error) };

  // Log override to agent_activity for audit trail
  await supabase.from('agent_activity').insert({
    agent_name:   'simon',
    action:       `Pipeline validation override: ${validated ? 'validated' : 'invalidated'} — ${reason}`,
    status:       'auto',
    trigger_type: 'manual',
    entity_type:  'content_item',
    entity_id:    id,
    proposed_actions: { reason, validated, overridden_by: user.id },
  });

  revalidatePath('/discovery/pipeline');
  return { success: true };
}

export async function getPainPointsForPicker() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('pain_points')
    .select('id, content, interview_id, discovery_interviews(contact_id, contacts(first_name, last_name))')
    .order('created_at', { ascending: false });

  if (error) throw new Error(humanizeError(error));
  return data ?? [];
}
