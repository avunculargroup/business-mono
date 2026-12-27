/**
 * The live wiring for briefHeadlines: Supabase for the store, Lex for the
 * titles, the team email for the notice. `runBriefHeadlines` holds the logic;
 * this file only connects it, so its tests need no database or model.
 */
import { supabase } from '@platform/db';
import { melbourneDate } from '@platform/shared';
import { lex } from '../../agents/compliance/index.js';
import { stepRequestContext } from '../../config/model.js';
import { createLogger } from '../../lib/logger.js';
import { deliverTeamEmail, loadCompanyFooter } from '../../lib/sendNewsDigest.js';
import { CLASSIFY_SCOPE_KEY, headlineVerdictsSchema } from './classify.js';
import { QUOTE_SCOPE_KEY, quoteVerdictsSchema } from './quote.js';
import { renderEditionEmail, renderVetEmail } from './email.js';
import {
  parseSettings,
  runBriefHeadlines,
  type BriefHeadlinesInput,
  type BriefHeadlinesResult,
  type BriefHeadlinesStore,
  type CuratedRef,
  type LoadedCandidate,
} from './run.js';

const log = createLogger('brief-headlines');

type ItemRow = {
  id: string;
  title: string;
  url: string;
  canonical_url: string | null;
  category: string | null;
  status: string;
  publisher: { name: string; status: string } | Array<{ name: string; status: string }> | null;
};

const ITEM_COLUMNS = 'id, title, url, canonical_url, category, status, publisher:publishers(name, status)';

function toCandidate(row: ItemRow): LoadedCandidate {
  const pub = Array.isArray(row.publisher) ? row.publisher[0] ?? null : row.publisher;
  return {
    id: row.id,
    title: row.title,
    url: row.url,
    canonical_url: row.canonical_url,
    category: row.category,
    status: row.status,
    publisher_status:
      pub?.status === 'approved' || pub?.status === 'ignored' || pub?.status === 'platform' ? pub.status : null,
    publisher_name: pub?.name ?? null,
  };
}

function fail(what: string, error: { message: string } | null): void {
  if (error) throw new Error(`brief headlines: ${what} failed: ${error.message}`);
}

export const supabaseHeadlinesStore: BriefHeadlinesStore = {
  async openEdition(input) {
    const { data: existing, error } = await supabase
      .from('brief_headline_editions')
      .select('id, status')
      .eq('edition_date', input.editionDate)
      .maybeSingle();
    fail('reading the edition', error);

    if (existing && existing.status !== 'pending') {
      return { id: existing.id, status: existing.status, existing: true };
    }
    if (existing) {
      const { error: clearError } = await supabase
        .from('brief_headline_reviews')
        .delete()
        .eq('edition_id', existing.id);
      fail('clearing a pending edition', clearError);
      const { error: clearQuotesError } = await supabase
        .from('brief_quote_candidates')
        .delete()
        .eq('edition_id', existing.id);
      fail('clearing a pending edition\'s quotes', clearQuotesError);
      const { error: windowError } = await supabase
        .from('brief_headline_editions')
        .update({ window_start: input.windowStart, window_end: input.windowEnd })
        .eq('id', existing.id);
      fail('updating the edition window', windowError);
      return { id: existing.id, status: 'pending', existing: false };
    }

    const { data, error: insertError } = await supabase
      .from('brief_headline_editions')
      .insert({ edition_date: input.editionDate, window_start: input.windowStart, window_end: input.windowEnd })
      .select('id')
      .single();
    fail('opening the edition', insertError);
    return { id: data!.id, status: 'pending', existing: false };
  },

  async loadCandidates(ids) {
    if (ids.length === 0) return [];
    const { data, error } = await supabase.from('news_items').select(ITEM_COLUMNS).in('id', ids);
    fail('loading curated items', error);
    return ((data ?? []) as unknown as ItemRow[]).map(toCandidate);
  },

  async loadTopUps(windowStart, excludeIds, limit) {
    let query = supabase
      .from('news_items')
      .select(`id, title, url, canonical_url, category, status, publisher:publishers!inner(name, status)`)
      .gte('fetched_at', windowStart)
      .neq('status', 'archived')
      .eq('publisher.status', 'approved')
      .order('relevance_score', { ascending: false, nullsFirst: false })
      .order('published_at', { ascending: false, nullsFirst: false })
      .limit(limit);
    if (excludeIds.length > 0) query = query.not('id', 'in', `(${excludeIds.join(',')})`);
    const { data, error } = await query;
    fail('loading top-ups', error);
    return ((data ?? []) as unknown as ItemRow[]).map(toCandidate);
  },

  async podcastTitles(ids) {
    const { data, error } = await supabase.from('podcast_episodes').select('id, title').in('id', ids);
    fail('loading podcast titles', error);
    return new Map((data ?? []).map((r) => [r.id as string, r.title as string]));
  },

  async insertReviews(rows) {
    if (rows.length === 0) return;
    const { error } = await supabase.from('brief_headline_reviews').insert(rows);
    fail('writing reviews', error);
  },

  async publish(editionId) {
    const { data, error } = await supabase.rpc('publish_brief_headline_edition', { p_edition_id: editionId });
    fail('publishing the edition', error);
    const row = (Array.isArray(data) ? data[0] : data) as { status: string; headlines: number } | null;
    return { status: row?.status ?? 'empty', headlines: row?.headlines ?? 0 };
  },

  async loadQuoteStories(ids) {
    if (ids.length === 0) return [];
    const { data, error } = await supabase
      .from('news_items')
      .select('id, title, source_name, body_markdown, paywalled')
      .in('id', ids);
    fail('loading story text for the quote', error);
    return (data ?? [])
      .filter((r) => r.paywalled !== true && typeof r.body_markdown === 'string' && r.body_markdown.length > 0)
      .map((r) => ({
        newsItemId: r.id as string,
        title: r.title as string,
        publisher: (r.source_name as string | null) ?? '',
        body: r.body_markdown as string,
      }));
  },

  async insertQuoteCandidates(rows) {
    if (rows.length === 0) return;
    const { error } = await supabase.from('brief_quote_candidates').insert(rows);
    fail('writing quote candidates', error);
  },

  async logActivity(row) {
    const { error } = await supabase.from('agent_activity').insert(row as never);
    if (error) log.error({ error: error.message }, 'failed to log brief headlines activity');
  },
};

/** Lex over the titles; null when the call fails, which withholds every title. */
async function classifyWithLex(prompt: string): Promise<unknown> {
  try {
    const response = await lex.generate([{ role: 'user', content: prompt }], {
      requestContext: stepRequestContext(CLASSIFY_SCOPE_KEY),
      structuredOutput: {
        schema: headlineVerdictsSchema,
        errorStrategy: 'fallback',
        fallbackValue: { verdicts: [] },
      },
    });
    return response.object ?? null;
  } catch (err) {
    log.warn({ err }, 'Lex headline classification failed — withholding every title');
    return null;
  }
}

/** Lex over the quote candidates; null when the call fails, which means no quote. */
async function judgeQuotesWithLex(prompt: string): Promise<unknown> {
  try {
    const response = await lex.generate([{ role: 'user', content: prompt }], {
      requestContext: stepRequestContext(QUOTE_SCOPE_KEY),
      structuredOutput: {
        schema: quoteVerdictsSchema,
        errorStrategy: 'fallback',
        fallbackValue: { verdicts: [], pick: null },
      },
    });
    return response.object ?? null;
  } catch (err) {
    log.warn({ err }, 'Lex quote judging failed — no quote today');
    return null;
  }
}

/**
 * Starts today's edition from a finished curation run. Fire-and-forget from
 * the routine: it logs and swallows every failure, so a slow Lex call or a
 * database error never delays or fails the team email.
 */
export async function startBriefHeadlines(input: {
  settingsRaw: unknown;
  windowStart: string;
  windowEnd: string;
  stories: Array<{ kind: 'news' | 'podcast'; id: string }>;
}): Promise<BriefHeadlinesResult | null> {
  const settings = parseSettings(input.settingsRaw);
  if (!settings) return null;

  const editionDate = melbourneDate(input.windowEnd);
  if (!editionDate) return null;

  const curated: CuratedRef[] = input.stories.map((s, i) => ({ kind: s.kind, id: s.id, editor_position: i }));
  const runInput: BriefHeadlinesInput = {
    editionDate,
    windowStart: input.windowStart,
    windowEnd: input.windowEnd,
    curated,
    settings,
  };

  try {
    const result = await runBriefHeadlines(runInput, {
      store: supabaseHeadlinesStore,
      classify: classifyWithLex,
      judgeQuotes: judgeQuotesWithLex,
      notify: async (notice) => {
        const company = await loadCompanyFooter();
        await deliverTeamEmail(
          { id: 'brief-headlines', title: 'Brief headlines' },
          renderEditionEmail(notice, company, process.env['WEB_APP_URL']),
        );
      },
      notifyVet: async (notice, recipientIds) => {
        const company = await loadCompanyFooter();
        await deliverTeamEmail(
          { id: 'brief-headlines-vet', title: 'Brief headlines: sites to vet' },
          renderVetEmail(notice, company, process.env['WEB_APP_URL']),
          { recipientIds },
        );
      },
    });
    log.info({ editionDate, ...result }, 'brief headlines run finished');
    return result;
  } catch (err) {
    log.error({ err, editionDate }, 'brief headlines run failed');
    return null;
  }
}
