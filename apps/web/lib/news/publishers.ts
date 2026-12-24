// Choices the publisher vetting screen offers. They match the CHECK
// constraints on publishers (20261224060000_publishers.sql).

export const REDISTRIBUTION_OPTIONS = ['internal_only', 'quotable', 'client_shareable'] as const;
export type Redistribution = (typeof REDISTRIBUTION_OPTIONS)[number];

export const REDISTRIBUTION_LABELS: Record<Redistribution, string> = {
  internal_only: 'Headline and link only',
  quotable: 'Short quotes allowed',
  client_shareable: 'Clients may share',
};

export const IGNORE_REASONS = [
  'aggregator',
  'personal_blog',
  'social',
  'paywalled_research',
  'vendor_marketing',
  'other',
] as const;
export type IgnoreReason = (typeof IGNORE_REASONS)[number];

export const IGNORE_REASON_LABELS: Record<IgnoreReason, string> = {
  aggregator: 'Aggregator',
  personal_blog: 'Personal blog',
  social: 'Social media',
  paywalled_research: 'Paywalled research',
  vendor_marketing: 'Vendor marketing',
  other: 'Other',
};
