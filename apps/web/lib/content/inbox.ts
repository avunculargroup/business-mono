import type { ContentStatus } from '@platform/shared';

/** The inbox's tabs, in order. */
export type InboxStage = 'draft' | 'review' | 'scheduled' | 'published' | 'archive';

export const INBOX_STAGES: Array<{ key: InboxStage; label: string; statuses: ContentStatus[]; empty: string }> = [
  // An idea is a draft nobody has started; it sits here with an "Idea" chip.
  { key: 'draft', label: 'Drafts', statuses: ['idea', 'draft'], empty: 'No drafts.' },
  { key: 'review', label: 'Review', statuses: ['review'], empty: 'Nothing in review.' },
  // Approved posts wait here for a date: LinkedIn only moves to scheduled
  // through the schedule panel, so approved is the step before it.
  { key: 'scheduled', label: 'Scheduled', statuses: ['approved', 'scheduled'], empty: 'Nothing scheduled.' },
  { key: 'published', label: 'Published', statuses: ['published'], empty: 'Nothing published.' },
  { key: 'archive', label: 'Archive', statuses: ['archived'], empty: 'Nothing archived.' },
];

export function parseStage(value: string | string[] | undefined): InboxStage {
  const v = Array.isArray(value) ? value[0] : value;
  return INBOX_STAGES.some((s) => s.key === v) ? (v as InboxStage) : 'draft';
}

export function stageOf(key: InboxStage) {
  return INBOX_STAGES.find((s) => s.key === key)!;
}

export interface InboxQuery {
  stage: InboxStage;
  account?: string | null;
  item?: string | null;
}

/** The inbox URL for a state. Drafts and "all accounts" are the defaults and stay out of it. */
export function inboxHref({ stage, account, item }: InboxQuery): string {
  const params = new URLSearchParams();
  if (stage !== 'draft') params.set('stage', stage);
  if (account) params.set('account', account);
  if (item) params.set('item', item);
  const query = params.toString();
  return query ? `/content?${query}` : '/content';
}
