/** The label for a draft with no social account. */
export const UNASSIGNED = 'Unassigned';

/**
 * Who a social account belongs to, from its display name.
 *
 * Accounts are named "<owner> (<platform>)" — "Chris (LinkedIn)", "Chris (X)" —
 * so stripping the platform suffix gives one owner for both of a person's
 * accounts. Null or blank is a draft no account was chosen for.
 */
export function accountOwner(displayName: string | null | undefined): string {
  const trimmed = displayName?.trim();
  if (!trimmed) return UNASSIGNED;
  return trimmed.replace(/\s*\((LinkedIn|X)\)$/, '').trim() || UNASSIGNED;
}

const PLATFORM_LABELS: Record<string, string> = {
  linkedin: 'LinkedIn',
  twitter_x: 'X',
  newsletter: 'Newsletter',
  blog: 'Blog',
  email: 'Email',
  idea: 'Idea',
};

/** "LinkedIn", "X", ...: the platform when an account names one, else the item type. */
export function platformLabel(platform: string | null | undefined, type: string): string {
  const key = platform || type;
  return PLATFORM_LABELS[key] ?? key;
}

/** "Chris · LinkedIn": one variant of a story, as a chip or a tab names it. */
export function variantLabel(item: { accountName: string | null; platform: string | null; type: string }): string {
  return `${accountOwner(item.accountName)} · ${platformLabel(item.platform, item.type)}`;
}
