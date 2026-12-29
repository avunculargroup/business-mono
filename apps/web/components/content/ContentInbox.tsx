'use client';

import { useOptimistic, useState, useTransition } from 'react';
import Link from 'next/link';
import { ChevronLeft, Image as ImageIcon, Newspaper, Plus } from 'lucide-react';
import { Button } from '@platform/ui/Button';
import { SlideOver } from '@platform/ui/SlideOver';
import { StatusChip } from '@platform/ui/StatusChip';
import type { ContentStatusCounts } from '@platform/data';
import { PageHeader } from '@/components/app-shell/PageHeader';
import { updateContentStatus } from '@/app/actions/content';
import { variantLabel } from '@/lib/content/accountOwner';
import { ageLabel, dayLabel, isToday } from '@/lib/content/dayLabel';
import { ALL_ACCOUNTS, INBOX_STAGES, inboxHref, stageOf, type InboxStage } from '@/lib/content/inbox';
import type { ContentStory } from '@/lib/content/stories';
import { NEWSLETTER_ITEM } from '@/lib/content/newsletterReview';
import { ContentForm } from './ContentForm';
import { NewsletterInboxRow } from './NewsletterInboxRow';
import { NewsletterStatsRow } from './NewsletterStatsRow';
import { NEWSLETTER_STATS_ITEM } from '@/lib/newsletter/stats';
import { NewsletterRunProvider } from './NewsletterRunProvider';
import { RunNewsletterModal } from './RunNewsletterModal';
import styles from './ContentInbox.module.css';

export interface ContentInboxProps {
  stage: InboxStage;
  counts: ContentStatusCounts;
  /** Every other account owner with an item in this stage, for the filter chips. */
  owners: string[];
  /** The owner filter: null for the signed-in founder's own ("Mine"), {@link ALL_ACCOUNTS}, or an owner. */
  account: string | null;
  stories: ContentStory[];
  /** The slug the draft pane shows, or null. */
  selectedSlug: string | null;
  /** `?item` was in the URL: below 1024px the draft takes the screen. */
  showDraft: boolean;
  /** The server's clock, so day headings and ages render the same on both sides. */
  now: string;
  teamMembers: { id: string; full_name: string }[];
  /** The draft pane's content, rendered by the page. */
  draft: React.ReactNode;
}

/** Stories bucketed under Melbourne day headings, in their existing order. */
function byDay(stories: ContentStory[], now: Date) {
  const days: Array<{ label: string; stories: ContentStory[] }> = [];
  for (const story of stories) {
    const label = dayLabel(story.createdAt, now);
    const last = days[days.length - 1];
    if (last?.label === label) last.stories.push(story);
    else days.push({ label, stories: [story] });
  }
  return days;
}

export function ContentInbox({
  stage,
  counts,
  owners,
  account,
  stories,
  selectedSlug,
  showDraft,
  now,
  teamMembers,
  draft,
}: ContentInboxProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [showRunNewsletter, setShowRunNewsletter] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  // A restored story leaves the Archive list at once; the revalidated page confirms it.
  const [visible, hide] = useOptimistic(stories, (current, key: string) => current.filter((s) => s.key !== key));

  const clock = new Date(now);
  const current = stageOf(stage);
  const days = byDay(visible, clock);

  const handleRestore = (story: ContentStory) => {
    setError(null);
    startTransition(async () => {
      hide(story.key);
      for (const card of story.cards) {
        const result = await updateContentStatus(card.id, 'draft');
        if (result && 'error' in result && result.error) {
          setError(result.error);
          return;
        }
      }
    });
  };

  const stageCount = (statuses: readonly string[]) =>
    statuses.reduce((sum, s) => sum + (counts[s as keyof ContentStatusCounts] ?? 0), 0);

  return (
    <NewsletterRunProvider>
      <div
        className={styles.inbox}
        data-view={showDraft ? 'draft' : 'list'}
        // A full-screen draft on a phone has its own action bar; the shell hides
        // its tab bar while this is in the page.
        data-hide-app-nav={showDraft || undefined}
      >
        <div className={styles.top}>
          <PageHeader title="Content">
            <Button variant="secondary" size="sm" onClick={() => setShowRunNewsletter(true)} aria-label="Run newsletter">
              <Newspaper size={16} strokeWidth={1.5} aria-hidden="true" />
              <span className={styles.actionText}>Run newsletter</span>
            </Button>
            <Button variant="primary" size="sm" onClick={() => setShowCreate(true)} aria-label="New content">
              <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
              <span className={styles.actionText}>New content</span>
            </Button>
          </PageHeader>
          {error && (
            <div className={styles.error} role="alert">
              Failed to update: {error}
              <button type="button" onClick={() => setError(null)} className={styles.dismissError}>
                Dismiss
              </button>
            </div>
          )}
          <nav className={styles.tabs} aria-label="Stage">
            {INBOX_STAGES.map((s) => (
              <Link
                key={s.key}
                href={inboxHref({ stage: s.key, account })}
                className={styles.tab}
                aria-current={s.key === stage ? 'page' : undefined}
              >
                {s.label} <span className={styles.tabCount}>{stageCount(s.statuses)}</span>
              </Link>
            ))}
          </nav>
        </div>

        <div className={styles.panes}>
          <section className={styles.list} aria-label={current.label}>
            {/* A newsletter run waiting for you is a draft; on another tab it reads as one of that tab's posts. */}
            {stage === 'draft' && (
              <NewsletterInboxRow
                href={inboxHref({ stage, account, item: NEWSLETTER_ITEM })}
                selected={selectedSlug === NEWSLETTER_ITEM}
              />
            )}
            {/* Sent issues are published work: how they did, and who joined or left. */}
            {stage === 'published' && (
              <NewsletterStatsRow
                href={inboxHref({ stage, account, item: NEWSLETTER_STATS_ITEM })}
                selected={selectedSlug === NEWSLETTER_STATS_ITEM}
              />
            )}
            {/* Nothing to filter in an empty stage. */}
            {stageCount(current.statuses) > 0 && (
              <nav className={styles.owners} aria-label="Account">
                {[null, ...owners, ALL_ACCOUNTS].map((owner) => (
                  <Link
                    key={owner ?? 'mine'}
                    href={inboxHref({ stage, account: owner })}
                    className={styles.owner}
                    aria-current={owner === account ? 'true' : undefined}
                  >
                    {owner === null ? 'Mine' : owner === ALL_ACCOUNTS ? 'All' : owner}
                  </Link>
                ))}
              </nav>
            )}

            {visible.length === 0 ? (
              <p className={styles.empty}>{current.empty}</p>
            ) : (
              days.map((day) => (
                <div key={day.label}>
                  <h2 className={styles.day}>{day.label}</h2>
                  <ul className={styles.rows}>
                    {day.stories.map((story) => {
                      const lead = story.cards[0];
                      const selected = story.cards.some((c) => c.slug === selectedSlug);
                      const fresh = isToday(story.createdAt, clock);
                      return (
                        <li key={story.key} className={styles.row} data-selected={selected || undefined}>
                          <Link
                            href={inboxHref({ stage, account, item: lead.slug })}
                            className={styles.rowLink}
                            aria-current={selected ? 'true' : undefined}
                          >
                            <span className={styles.rowMain}>
                              <span className={styles.rowTitle}>
                                {fresh && (
                                  <span className={styles.fresh}>
                                    <span className={styles.srOnly}>New today: </span>
                                  </span>
                                )}
                                <span className={styles.titleText}>{lead.title || 'Untitled'}</span>
                              </span>
                              {lead.excerpt && <span className={styles.excerpt}>{lead.excerpt}</span>}
                              <span className={styles.chips}>
                                {story.cards.map((card) => (
                                  <StatusChip key={card.id} label={variantLabel(card)} />
                                ))}
                                {story.cards.some((c) => c.status === 'idea') && <StatusChip label="Idea" />}
                              </span>
                            </span>
                            <span className={styles.rowSide}>
                              <span className={styles.age}>{ageLabel(story.createdAt, clock)}</span>
                              {story.cards.some((c) => c.hasImage) && (
                                <span className={styles.thumb} aria-label="Has an image" role="img">
                                  <ImageIcon size={18} strokeWidth={1.5} aria-hidden="true" />
                                </span>
                              )}
                            </span>
                          </Link>
                          {stage === 'archive' && (
                            <div className={styles.rowActions}>
                              <Button variant="secondary" size="sm" onClick={() => handleRestore(story)}>
                                Restore
                              </Button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))
            )}
          </section>

          <section className={styles.draft} aria-label="Draft">
            <Link href={inboxHref({ stage, account })} className={styles.back}>
              <ChevronLeft size={18} strokeWidth={1.5} aria-hidden="true" />
              {current.label}
            </Link>
            {draft}
          </section>
        </div>

        <SlideOver
          open={showCreate}
          onClose={() => setShowCreate(false)}
          title="New content"
          footer={
            <>
              <Button variant="secondary" onClick={() => setShowCreate(false)}>
                Cancel
              </Button>
              <Button variant="primary" type="submit" form="content-form" loading={isSubmitting}>
                Save
              </Button>
            </>
          }
        >
          <ContentForm
            teamMembers={teamMembers}
            onSuccess={() => setShowCreate(false)}
            onPendingChange={setIsSubmitting}
          />
        </SlideOver>

        <RunNewsletterModal open={showRunNewsletter} onClose={() => setShowRunNewsletter(false)} />
      </div>
    </NewsletterRunProvider>
  );
}
