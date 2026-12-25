import type { ContentStatus } from '@platform/shared';

/** The inbox's tabs, in order. */
export type InboxStage = 'draft' | 'scheduled' | 'published' | 'archive';

export const INBOX_STAGES: Array<{ key: InboxStage; label: string; statuses: ContentStatus[]; empty: string }> = [
  // An idea is a draft nobody has started; it sits here with an "Idea" chip.
  { key: 'draft', label: 'Drafts', statuses: ['idea', 'draft'], empty: 'No drafts.' },
  // Everything is a draft until its owner schedules it: scheduling is the sign-off.
  { key: 'scheduled', label: 'Scheduled', statuses: ['scheduled'], empty: 'Nothing scheduled.' },
  { key: 'published', label: 'Published', statuses: ['published'], empty: 'Nothing published.' },
  { key: 'archive', label: 'Archive', statuses: ['archived'], empty: 'Nothing archived.' },
];

/** A retired stage (`?stage=review`) or anything unknown falls back to Drafts. */
export function parseStage(value: string | string[] | undefined): InboxStage {
  const v = Array.isArray(value) ? value[0] : value;
  return INBOX_STAGES.some((s) => s.key === v) ? (v as InboxStage) : 'draft';
}

export function stageOf(key: InboxStage) {
  return INBOX_STAGES.find((s) => s.key === key)!;
}

/** The account filter value for every owner. No account param means the signed-in founder's own. */
export const ALL_ACCOUNTS = 'all';

export interface InboxQuery {
  stage: InboxStage;
  /** An owner label, {@link ALL_ACCOUNTS}, or null for "Mine". */
  account?: string | null;
  item?: string | null;
}

/** The inbox URL for a state. Drafts and "Mine" are the defaults and stay out of it. */
export function inboxHref({ stage, account, item }: InboxQuery): string {
  const params = new URLSearchParams();
  if (stage !== 'draft') params.set('stage', stage);
  if (account) params.set('account', account);
  if (item) params.set('item', item);
  const query = params.toString();
  return query ? `/content?${query}` : '/content';
}
