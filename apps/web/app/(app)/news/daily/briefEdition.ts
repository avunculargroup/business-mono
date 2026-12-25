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

export interface BriefEdition {
  id: string;
  editionDate: string;
  status: EditionStatus;
  publishedAt: string | null;
  reviews: EditionReview[];
  headlines: EditionHeadline[];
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

  const [{ data: reviews }, { data: headlines }] = await Promise.all([
    supabase
      .from('brief_headline_reviews')
      .select(
        'id, title, eligibility, compliance_class, compliance_notes, verdict, origin, editor_position, created_at, site_host, site_suggestion, site_name, site_reason, story_vetted_at, news_item:news_items(url, canonical_url, source_name, publisher:publishers(name, status))',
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
  ]);

  type ReviewRow = {
    id: string;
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
  };
}
