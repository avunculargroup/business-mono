import { supabase } from '@platform/db';
import type { Json } from '@platform/db';
import { checkMinuteCopy } from '@platform/shared';
import { charlie } from '../../agents/contentCreator/index.js';
import { lex, complianceVerdictSchema, type ComplianceVerdict } from '../../agents/compliance/index.js';
import { fetchUrl } from '../../agents/researcher/tools.js';
import { stepRequestContext } from '../../config/model.js';
import { createLogger } from '../../lib/logger.js';
import { libraryDraftSchema, type LibraryDraft } from './schemas.js';
import {
  buildDraftLexPrompt,
  buildDraftPrompt,
  draftShapeProblem,
  slugify,
  type ClientType,
  type DraftSection,
  type ReadSource,
} from './prompts.js';

const log = createLogger('library-draft');

// Fail-safe: a compliance gate must never fail open. If Lex errors, the verdict
// is "route to a human", never a silent pass.
const FAILSAFE_VERDICT: ComplianceVerdict = {
  passes: false,
  flags: [],
  rationale: 'Compliance review could not be completed. Read this draft in full before publishing.',
  suggested_rewrite: null,
};

/** How many slugs to try before giving up on a title that keeps colliding. */
const SLUG_ATTEMPTS = 5;

interface BriefRow {
  id: string;
  section_id: string;
  title: string;
  scope: string;
  source_urls: string[];
  requested_by: string | null;
  status: string;
}

export interface DraftSourceRecord {
  url: string;
  title: string | null;
  read: boolean;
}

type FetchResult = { title?: string; markdown?: string };

/** Read one source. Never throws: a page that cannot be read is recorded as such. */
async function readSource(url: string): Promise<{ record: DraftSourceRecord; source: ReadSource | null }> {
  try {
    const fetched = (await fetchUrl.execute!({ url } as never, {} as never)) as FetchResult;
    const markdown = (fetched.markdown ?? '').trim();
    const title = fetched.title?.trim() || url;
    if (!markdown) return { record: { url, title, read: false }, source: null };
    return { record: { url, title, read: true }, source: { url, title, markdown } };
  } catch (err) {
    log.warn({ err, url }, 'source could not be read');
    return { record: { url, title: null, read: false }, source: null };
  }
}

/** Charlie drafts the entry from the sources. Empty body on failure. */
async function writeDraft(prompt: string): Promise<LibraryDraft> {
  const fallback: LibraryDraft = { title: '', body: '', regulatory_references: [] };
  const response = await charlie.generate([{ role: 'user', content: prompt }], {
    requestContext: stepRequestContext('library_draft.write'),
    // No tools: the sources in the prompt are the whole input. With his
    // research and persist tools on (28 Dec 2026, the first run), Charlie
    // searched, saved one draft to content_items and returned his working
    // notes as the body. Same fix as the social image brief (PR 533).
    toolChoice: 'none',
    structuredOutput: { schema: libraryDraftSchema, errorStrategy: 'fallback', fallbackValue: fallback },
  });
  return libraryDraftSchema.parse(response.object ?? fallback);
}

/** Lex reviews the draft for advice risk. Never throws (fail-safe). */
async function reviewDraft(section: DraftSection, title: string, body: string): Promise<ComplianceVerdict> {
  try {
    const response = await lex.generate(
      [{ role: 'user', content: buildDraftLexPrompt({ section, title, body }) }],
      {
        requestContext: stepRequestContext('library_draft.compliance_check'),
        structuredOutput: {
          schema: complianceVerdictSchema,
          errorStrategy: 'fallback',
          fallbackValue: FAILSAFE_VERDICT,
        },
      },
    );
    return complianceVerdictSchema.parse(response.object ?? FAILSAFE_VERDICT);
  } catch {
    return FAILSAFE_VERDICT;
  }
}

async function fail(briefId: string, message: string): Promise<void> {
  await supabase
    .from('client_library_briefs')
    .update({ status: 'failed', error: message, completed_at: new Date().toISOString() })
    .eq('id', briefId);
}

/**
 * Draft one Library brief: read its sources, have Charlie draft from them, run
 * the copy check and Lex, and write the draft to client_library_entries as
 * 'lex_review'. Called by libraryBriefListener once it has claimed the brief
 * (status = 'drafting'). Nothing here publishes: the draft waits in the
 * /compliance queue for a founder. On any failure the brief is marked 'failed'
 * with a reason the founder can act on.
 */
export async function draftLibraryBrief(briefId: string): Promise<void> {
  const { data: brief, error } = await supabase
    .from('client_library_briefs')
    .select('id, section_id, title, scope, source_urls, requested_by, status')
    .eq('id', briefId)
    .single();
  if (error || !brief) {
    log.error({ briefId, error: error?.message }, 'brief not found');
    return;
  }
  const row = brief as BriefRow;

  try {
    const { data: sectionRow, error: sectionError } = await supabase
      .from('client_library_sections')
      .select('key, title, client_type')
      .eq('id', row.section_id)
      .single();
    if (sectionError || !sectionRow) {
      await fail(briefId, 'The section for this brief no longer exists.');
      return;
    }
    const section: DraftSection = {
      key: sectionRow.key,
      title: sectionRow.title,
      clientType: sectionRow.client_type as ClientType,
    };

    const { data: siblings } = await supabase
      .from('client_library_entries')
      .select('title, sort_order')
      .eq('section_id', row.section_id);
    const existing = (siblings ?? []) as Array<{ title: string; sort_order: number }>;

    const reads = await Promise.all(row.source_urls.map((url) => readSource(url)));
    const records = reads.map((r) => r.record);
    const sources = reads.flatMap((r) => (r.source ? [r.source] : []));

    if (sources.length === 0) {
      await fail(briefId, 'None of the sources could be read. Check the links and add the brief again.');
      return;
    }

    const draft = await writeDraft(
      buildDraftPrompt({
        section,
        title: row.title,
        scope: row.scope,
        sources,
        existingTitles: existing.map((e) => e.title),
      }),
    );
    const title = draft.title.trim() || row.title.trim();
    const body = draft.body.trim();
    if (!body) {
      await fail(briefId, 'Charlie could not write a draft from these sources. Try again, or add a fuller source.');
      return;
    }
    const shapeProblem = draftShapeProblem(body);
    if (shapeProblem) {
      log.warn({ briefId, shapeProblem, preview: body.slice(0, 500) }, 'draft not in the entry shape');
      await fail(briefId, `Charlie's answer was not an entry (${shapeProblem}). Try again.`);
      return;
    }

    const copyFlags = checkMinuteCopy(`${title}\n\n${body}`);
    const verdict = await reviewDraft(section, title, body);
    const sortOrder = existing.reduce((max, e) => Math.max(max, e.sort_order), 0) + 10;

    // Slugs are unique across the whole Library, so a title that matches an
    // existing entry gets a numbered slug rather than failing the brief.
    const base = slugify(title);
    let entryId: string | null = null;
    for (let attempt = 1; attempt <= SLUG_ATTEMPTS && !entryId; attempt += 1) {
      const slug = attempt === 1 ? base : `${base}-${attempt}`;
      const { data: inserted, error: insertError } = await supabase
        .from('client_library_entries')
        .insert({
          section_id: row.section_id,
          slug,
          title,
          body,
          regulatory_references: draft.regulatory_references.map((r) => r.trim()).filter(Boolean),
          // Waits for a founder. published_requires_lex_review would reject
          // anything further along.
          status: 'lex_review',
          sort_order: sortOrder,
          created_by: row.requested_by,
          brief_id: row.id,
          lex_verdict: verdict as unknown as Json,
          copy_flags: copyFlags as unknown as Json,
          draft_sources: records as unknown as Json,
        })
        .select('id')
        .single();
      if (insertError?.code === '23505') continue;
      if (insertError || !inserted) throw new Error(insertError?.message ?? 'insert returned no row');
      entryId = inserted.id;
    }
    if (!entryId) {
      await fail(briefId, 'An entry with this title already exists. Give the brief a different working title.');
      return;
    }

    await supabase
      .from('client_library_briefs')
      .update({ status: 'drafted', entry_id: entryId, error: null, completed_at: new Date().toISOString() })
      .eq('id', briefId);

    // Lex's verdict is logged under its own name, as every Lex review is. It
    // lands as 'auto': the /compliance queue, not the approval wall, is where a
    // founder acts on it.
    const { error: activityError } = await supabase.from('agent_activity').insert({
      agent_name: 'lex',
      action: verdict.passes ? 'Library draft review: passed' : 'Library draft review: flagged',
      status: 'auto',
      trigger_type: 'agent',
      entity_type: 'client_library_entries',
      entity_id: entryId,
      notes: verdict.rationale,
    });
    if (activityError) log.error({ error: activityError.message }, 'failed to log Lex verdict');

    log.info(
      { briefId, entryId, passes: verdict.passes, copyFlags: copyFlags.length, sources: sources.length },
      'draft written',
    );
  } catch (err) {
    log.error({ err, briefId }, 'failed to draft brief');
    await fail(briefId, 'The draft could not be written. Try again.');
  }
}
