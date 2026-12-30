import { supabase } from '@platform/db';
import type { Json } from '@platform/db';
import { checkMinuteCopy } from '@platform/shared';
import { charlie } from '../../agents/contentCreator/index.js';
import { lex, complianceVerdictSchema, type ComplianceVerdict } from '../../agents/compliance/index.js';
import { stepRequestContext } from '../../config/model.js';
import { createLogger } from '../../lib/logger.js';
import { slugify } from '../libraryDraft/prompts.js';
import { reportDraftSchema, type ReportDraft } from './schemas.js';
import {
  buildDraftLexPrompt,
  buildDraftPrompt,
  draftProblem,
  publishedOn,
  publisherName,
  tidyDraft,
} from './prompts.js';

const log = createLogger('report-draft');

// Fail-safe: a compliance gate must never fail open. If Lex errors, the verdict
// is "route to a human", never a silent pass.
const FAILSAFE_VERDICT: ComplianceVerdict = {
  passes: false,
  flags: [],
  rationale: 'Compliance review could not be completed. Read this summary in full before publishing.',
  suggested_rewrite: null,
};

/** Drafts per report watch run. Each is two model calls; a backlog clears over a few runs. */
export const MAX_DRAFTS_PER_RUN = 10;

/** Below this relevance score a report is left out: most quotable reports are general macro. */
export const MIN_RELEVANCE = 0.5;

/** Reports with less text than this have nothing to summarise from. */
const MIN_BODY_CHARS = 500;

const SLUG_ATTEMPTS = 5;

interface ReportRow {
  id: string;
  title: string;
  publisher: string;
  published_at: string | null;
  published_at_source: string | null;
  source_url: string;
  canonical_url: string | null;
  file_format: string;
  page_count: number | null;
  body: string | null;
  news_item_id: string | null;
}

/** Quotable, current reports with no Minute row yet, newest first. */
async function loadCandidates(): Promise<ReportRow[]> {
  const [{ data: reports, error }, { data: drafted }] = await Promise.all([
    supabase
      .from('reports')
      .select(
        'id, title, publisher, published_at, published_at_source, source_url, canonical_url, file_format, page_count, body, news_item_id',
      )
      .eq('redistribution', 'quotable')
      .is('superseded_at', null)
      .not('news_item_id', 'is', null)
      .order('created_at', { ascending: false })
      .limit(100),
    supabase.from('client_reports').select('report_id'),
  ]);
  if (error) {
    log.error({ error: error.message }, 'failed to read reports');
    return [];
  }
  const done = new Set((drafted ?? []).map((row) => row.report_id));
  const fresh = ((reports ?? []) as ReportRow[]).filter(
    (report) => !done.has(report.id) && (report.body ?? '').length >= MIN_BODY_CHARS,
  );
  if (fresh.length === 0) return [];

  // The feed's relevance score, so a paper on African debt markets is not
  // drafted for a bitcoin treasury audience.
  const { data: items } = await supabase
    .from('news_items')
    .select('id, relevance_score')
    .in('id', fresh.map((report) => report.news_item_id!));
  const score = new Map((items ?? []).map((item) => [item.id, Number(item.relevance_score ?? 0)]));
  return fresh.filter((report) => (score.get(report.news_item_id!) ?? 0) >= MIN_RELEVANCE);
}

/** Charlie writes the summary and key points from the report's text. Empty on failure. */
async function writeDraft(prompt: string): Promise<ReportDraft> {
  const fallback: ReportDraft = { kind: '', summary: '', key_points: [] };
  try {
    const response = await charlie.generate([{ role: 'user', content: prompt }], {
      requestContext: stepRequestContext('report_draft.write'),
      // No tools: the report text in the prompt is the whole input (see the
      // same choice in libraryDraft).
      toolChoice: 'none',
      structuredOutput: { schema: reportDraftSchema, errorStrategy: 'fallback', fallbackValue: fallback },
    });
    return reportDraftSchema.parse(response.object ?? fallback);
  } catch (err) {
    log.warn({ err }, 'draft could not be written');
    return fallback;
  }
}

/** Lex reviews the summary for advice risk. Never throws (fail-safe). */
async function reviewDraft(input: Parameters<typeof buildDraftLexPrompt>[0]): Promise<ComplianceVerdict> {
  try {
    const response = await lex.generate([{ role: 'user', content: buildDraftLexPrompt(input) }], {
      requestContext: stepRequestContext('report_draft.compliance_check'),
      structuredOutput: {
        schema: complianceVerdictSchema,
        errorStrategy: 'fallback',
        fallbackValue: FAILSAFE_VERDICT,
      },
    });
    return complianceVerdictSchema.parse(response.object ?? FAILSAFE_VERDICT);
  } catch {
    return FAILSAFE_VERDICT;
  }
}

/** Draft one report's Minute row. Returns true when a row was written. Never throws. */
export async function draftClientReport(report: ReportRow): Promise<boolean> {
  try {
    const publisher = publisherName(report.publisher);
    const draft = tidyDraft(
      await writeDraft(buildDraftPrompt({ title: report.title, publisher, body: report.body ?? '' })),
    );
    const problem = draftProblem(draft);
    if (problem) {
      log.warn({ reportId: report.id, problem }, 'draft not usable');
      return false;
    }

    const copyFlags = checkMinuteCopy([draft.summary, ...draft.keyPoints].join('\n'));
    const verdict = await reviewDraft({
      title: report.title,
      publisher,
      summary: draft.summary,
      keyPoints: draft.keyPoints,
    });

    const base = slugify(report.title);
    let rowId: string | null = null;
    for (let attempt = 1; attempt <= SLUG_ATTEMPTS && !rowId; attempt += 1) {
      const slug = attempt === 1 ? base : `${base}-${attempt}`;
      const { data: inserted, error } = await supabase
        .from('client_reports')
        .insert({
          report_id: report.id,
          slug,
          title: report.title,
          publisher_name: publisher,
          report_kind: draft.kind,
          published_on: publishedOn(report.published_at, report.published_at_source),
          // The publisher's address, never BTS's stored copy.
          source_url: report.canonical_url ?? report.source_url,
          file_format: report.file_format === 'pdf' ? 'pdf' : 'html',
          page_count: report.page_count,
          summary: draft.summary,
          key_points: draft.keyPoints,
          // Waits for a founder on /compliance. The publish constraint and the
          // gate would reject anything further along.
          status: 'lex_review',
          lex_verdict: verdict as unknown as Json,
          copy_flags: copyFlags as unknown as Json,
        })
        .select('id')
        .single();
      if (error?.code === '23505') {
        // A second run racing this one already drafted the report.
        if (/report_id/.test(error.message ?? '')) return false;
        continue;
      }
      if (error || !inserted) throw new Error(error?.message ?? 'insert returned no row');
      rowId = inserted.id;
    }
    if (!rowId) return false;

    const { error: activityError } = await supabase.from('agent_activity').insert({
      agent_name: 'lex',
      action: verdict.passes ? 'Report summary review: passed' : 'Report summary review: flagged',
      status: 'auto',
      trigger_type: 'agent',
      entity_type: 'client_reports',
      entity_id: rowId,
      notes: verdict.rationale,
    });
    if (activityError) log.error({ error: activityError.message }, 'failed to log Lex verdict');
    return true;
  } catch (err) {
    log.error({ err, reportId: report.id }, 'failed to draft report');
    return false;
  }
}

/**
 * Draft Minute rows for quotable reports that have none, at the end of a
 * report watch run. Nothing here publishes: each draft waits as 'lex_review'
 * in the /compliance queue for a founder. Returns how many were drafted.
 */
export async function draftClientReports(limit = MAX_DRAFTS_PER_RUN): Promise<number> {
  try {
    const candidates = (await loadCandidates()).slice(0, limit);
    let drafted = 0;
    for (const report of candidates) {
      if (await draftClientReport(report)) drafted += 1;
    }
    if (candidates.length > 0) log.info({ candidates: candidates.length, drafted }, 'report drafts written');
    return drafted;
  } catch (err) {
    log.error({ err }, 'report drafting failed');
    return 0;
  }
}
