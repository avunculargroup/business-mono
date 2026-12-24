/**
 * Which curated candidates can become a Brief headline, and why the others
 * can't. Pure: the runner loads the rows, this decides.
 *
 * Checked in a fixed order so a candidate gets the first reason that applies,
 * the same reason every run. Spec: "Feature Spec — Headlines in The Brief
 * (Minute)", Pipeline → eligibility.
 */
import { isWrapperUrl } from '@platform/shared';

export const HEADLINE_CATEGORIES = ['regulatory', 'corporate', 'macro', 'international'] as const;

export type Eligibility =
  | 'eligible'
  | 'podcast'
  | 'email_issue'
  | 'unresolved_link'
  | 'bad_title'
  | 'unvetted_publisher'
  | 'ignored_publisher'
  | 'archived'
  | 'no_category';

/** One news_items row with its publisher, as the runner loads it. */
export interface HeadlineCandidate {
  id: string;
  title: string;
  url: string;
  canonical_url: string | null;
  category: string | null;
  status: string;
  publisher_status: 'approved' | 'ignored' | null;
}

/**
 * A title that cannot stand alone as a headline: a bare hash ("ad9c4f8d"),
 * fewer than three words, or a newsletter's issue label.
 */
export function isBadTitle(title: string): boolean {
  const t = title.trim();
  if (/^[0-9a-f]{6,}$/i.test(t)) return true;
  return t.split(/\s+/).filter(Boolean).length < 3;
}

export function eligibilityOf(item: HeadlineCandidate): Eligibility {
  const link = item.canonical_url ?? item.url;
  // A newsletter's own issue is a digest, not a headline, even with a web copy.
  if (/^email:\/\//i.test(item.url)) return 'email_issue';
  if (!/^https?:\/\//i.test(link) || isWrapperUrl(link)) return 'unresolved_link';
  if (isBadTitle(item.title)) return 'bad_title';
  if (item.publisher_status === null) return 'unvetted_publisher';
  if (item.publisher_status === 'ignored') return 'ignored_publisher';
  if (item.status === 'archived') return 'archived';
  if (!item.category || !(HEADLINE_CATEGORIES as readonly string[]).includes(item.category)) {
    return 'no_category';
  }
  return 'eligible';
}
