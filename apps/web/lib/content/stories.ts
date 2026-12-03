import type { ContentCard } from '@platform/data';
import { accountOwner } from './accountOwner';

/**
 * One row of the content inbox: the drafts written from one news story.
 *
 * Charlie drafts LinkedIn and X from the same story, so a list of stories is
 * half as long as a list of drafts. An item with no story is a story of one.
 */
export interface ContentStory {
  /** The news item id, or the item's own id when it has no story. */
  key: string;
  /** The variants, owner then platform (LinkedIn before X). The first leads the row. */
  cards: ContentCard[];
  /** The newest variant's creation time: when the story arrived in the inbox. */
  createdAt: string;
}

const PLATFORM_ORDER = ['linkedin', 'twitter_x'];

type Variant = { accountName: string | null; platform: string | null; type: string };

function platformRank(v: Variant): number {
  const i = PLATFORM_ORDER.indexOf(v.platform ?? v.type);
  return i === -1 ? PLATFORM_ORDER.length : i;
}

/** Variant order, wherever variants are listed: by owner, then LinkedIn before X. */
export function compareVariants(a: Variant, b: Variant): number {
  return accountOwner(a.accountName).localeCompare(accountOwner(b.accountName)) || platformRank(a) - platformRank(b);
}

/**
 * Group inbox cards into stories, keyed on the news item and falling back to the
 * item's own id. Stories come out newest first by their newest variant,
 * whatever order the cards arrived in.
 */
export function groupIntoStories(cards: ContentCard[]): ContentStory[] {
  const byKey = new Map<string, ContentCard[]>();
  for (const card of cards) {
    const key = card.newsItemId ?? card.id;
    const group = byKey.get(key);
    if (group) group.push(card);
    else byKey.set(key, [card]);
  }

  return [...byKey.entries()]
    .map(([key, group]) => ({
      key,
      cards: [...group].sort(compareVariants),
      createdAt: group.reduce((newest, c) => (c.createdAt > newest ? c.createdAt : newest), group[0].createdAt),
    }))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
}
