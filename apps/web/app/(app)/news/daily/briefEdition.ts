import { BRIEF_NO_CREDIT_NOTE, BRIEF_NO_CREDIT_SKIPPED } from '@platform/shared';
import type { createClient } from '@/lib/supabase/server';

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type EditionStatus = 'pending' | 'published' | 'empty' | 'withdrawn';

export interface EditionReview {
  id: string;
  title: string | null;
  sourceName: string | null;
  url: string | null;
  eligibility: string;
  complianceClass: string | null;
  complianceNotes: string | null;
  verdict: 'pending' | 'neutral' | 'withheld' | 'reinstated' | 'dropped';
  origin: 'curated' | 'top_up';
  /** Set on a story from a site nobody has vetted. */
  site: {
    host: string;
    /** A platform such as LinkedIn: its stories are kept one at a time. */
    platform: boolean;
    suggestion: 'approve' | 'ignore' | null;
    name: string | null;
    reason: string | null;
    keptOnItsOwn: boolean;
  } | null;
}

export interface EditionHeadline {
  id: string;
  title: string;
  sourceName: string;
  sourceUrl: string;
  category: string;
  paywalled: boolean;
  withdrawn: boolean;
}

/** A line considered for the quote of the day, as Lex left it. */
export interface EditionQuote {
  id: string;
  text: string;
  speakerName: string | null;
  speakerRole: string | null;
  storyTitle: string | null;
  verdict: 'chosen' | 'passed' | 'withheld' | 'set_aside' | 'dropped';
  complianceClass: string | null;
  notes: string | null;
}

export interface BriefEdition {
  id: string;
  editionDate: string;
  status: EditionStatus;
  publishedAt: string | null;
  reviews: EditionReview[];
  headlines: EditionHeadline[];
  /** Every line Lex judged for the quote of the day; at most one is chosen. */
  quotes: EditionQuote[];
  /** Subscribers can see the chosen quote now. */
  quoteLive: boolean;
  /** The run found the model out of credit, so Lex checked nothing. */
  noCredit: boolean;
  /** The newest "Run Lex again" for this edition, if any. */
  rerun: { status: 'pending' | 'working' | 'done' | 'failed'; error: string | null } | null;
}

/**
 * The newest edition on or before today, with everything the review panel
 * shows. A day the run hasn't reached yet shows the last one, labelled with
 * its own date.
 */
export async function loadBriefEdition(supabase: Supabase, today: string): Promise<BriefEdition | null> {
  const { data: edition } = await supabase
    .from('brief_headline_editions')
    .select('id, edition_date, status, published_at')
    .lte('edition_date', today)
    .order('edition_date', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!edition) return null;

  const [{ data: reviews }, { data: headlines }, { data: quotes }, { data: live }, { data: rerun }] = await Promise.all([
    supabase
      .from('brief_headline_reviews')
      .select(
        'id, news_item_id, title, eligibility, compliance_class, compliance_notes, verdict, origin, editor_position, created_at, site_host, site_suggestion, site_name, site_reason, story_vetted_at, news_item:news_items(url, canonical_url, source_name, publisher:publishers(name, status))',
      )
      .eq('edition_id', edition.id)
      .order('editor_position', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: true }),
    supabase
      .from('brief_headlines')
      .select('id, title, source_name, source_url, category, paywalled, withdrawn_at, published_at')
      .eq('edition_id', edition.id)
      .order('category', { ascending: true })
      .order('published_at', { ascending: false }),
    supabase
      .from('brief_quote_candidates')
      .select('id, news_item_id, quote_text, speaker_name, speaker_role, verdict, compliance_class, notes, news_item:news_items(title)')
      .eq('edition_id', edition.id)
      .order('created_at', { ascending: true }),
    supabase
      .from('brief_quotes')
      .select('id, headline:brief_headlines(withdrawn_at)')
      .eq('edition_id', edition.id)
      .is('withdrawn_at', null)
      .maybeSingle(),
    supabase
      .from('brief_headline_rerun_requests')
      .select('status, error')
      .eq('edition_id', edition.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  type ReviewRow = {
    id: string;
    news_item_id: string | null;
    title: string | null;
    eligibility: string;
    compliance_class: string | null;
    compliance_notes: string | null;
    verdict: EditionReview['verdict'];
    origin: EditionReview['origin'];
    site_host: string | null;
    site_suggestion: 'approve' | 'ignore' | null;
    site_name: string | null;
    site_reason: string | null;
    story_vetted_at: string | null;
    news_item: {
      url: string | null;
      canonical_url: string | null;
      source_name: string | null;
      publisher: { name: string; status: string } | null;
    } | null;
  };

  type QuoteRow = {
    id: string;
    news_item_id: string | null;
    quote_text: string;
    speaker_name: string | null;
    speaker_role: string | null;
    verdict: EditionQuote['verdict'];
    compliance_class: string | null;
    notes: string | null;
    news_item: { title: string | null } | null;
  };
  // The title as the review cleaned it, the one the headline carries.
  const titleOf = new Map(((reviews ?? []) as unknown as ReviewRow[]).map((r) => [r.news_item_id, r.title]));
  const liveRow = live as unknown as { headline: { withdrawn_at: string | null } | null } | null;

  return {
    id: edition.id,
    editionDate: edition.edition_date,
    status: edition.status as EditionStatus,
    publishedAt: edition.published_at,
    reviews: ((reviews ?? []) as unknown as ReviewRow[]).map((r) => ({
      id: r.id,
      title: r.title,
      sourceName:
        r.news_item?.publisher?.status === 'approved' || r.news_item?.publisher?.status === 'platform'
          ? r.news_item.publisher.name
          : (r.site_host ?? r.news_item?.source_name ?? null),
      url: r.news_item?.canonical_url ?? r.news_item?.url ?? null,
      eligibility: r.eligibility,
      complianceClass: r.compliance_class,
      complianceNotes: r.compliance_notes,
      verdict: r.verdict,
      origin: r.origin,
      site: r.site_host
        ? {
            host: r.site_host,
            platform: r.news_item?.publisher?.status === 'platform',
            suggestion: r.site_suggestion,
            name: r.site_name,
            reason: r.site_reason,
            keptOnItsOwn: r.story_vetted_at !== null,
          }
        : null,
    })),
    headlines: (headlines ?? []).map((h) => ({
      id: h.id,
      title: h.title,
      sourceName: h.source_name,
      sourceUrl: h.source_url,
      category: h.category,
      paywalled: h.paywalled,
      withdrawn: h.withdrawn_at !== null,
    })),
    quotes: ((quotes ?? []) as unknown as QuoteRow[]).map((q) => ({
      id: q.id,
      text: q.quote_text,
      speakerName: q.speaker_name,
      speakerRole: q.speaker_role,
      storyTitle: titleOf.get(q.news_item_id) ?? q.news_item?.title ?? null,
      verdict: q.verdict,
      complianceClass: q.compliance_class,
      notes: q.notes,
    })),
    // A quote whose headline was withdrawn is hidden from subscribers too.
    quoteLive: liveRow !== null && liveRow.headline?.withdrawn_at === null,
    noCredit: ((reviews ?? []) as unknown as ReviewRow[]).some(
      (r) => r.compliance_notes === BRIEF_NO_CREDIT_NOTE || r.compliance_notes === BRIEF_NO_CREDIT_SKIPPED,
    ),
    rerun: rerun ? { status: rerun.status as NonNullable<BriefEdition['rerun']>['status'], error: rerun.error } : null,
  };
}
