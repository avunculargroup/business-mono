import { createClient } from '@/lib/supabase/server';
import { getRepositories } from '@/lib/repositories';
import { resolveReadContext } from '@platform/data-supabase';
import { ContentInbox } from '@/components/content/ContentInbox';
import { DraftPane } from '@/components/content/DraftPane';
import { NewsletterReview } from '@/components/content/NewsletterReview';
import { accountOwner, UNASSIGNED } from '@/lib/content/accountOwner';
import { ALL_ACCOUNTS, inboxHref, parseStage, stageOf } from '@/lib/content/inbox';
import { groupIntoStories } from '@/lib/content/stories';
import { NEWSLETTER_ITEM } from '@/lib/content/newsletterReview';
import { NewsletterStats } from '@/components/content/NewsletterStats';
import { NEWSLETTER_STATS_ITEM } from '@/lib/newsletter/stats';
import styles from './page.module.css';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || null;

/**
 * The content inbox: `/content?stage=draft&account=<owner>&item=<slug>`.
 *
 * With no `account` the list is the signed-in founder's own posts ("Mine");
 * `account=all` shows everyone's, and an owner label shows that owner's.
 *
 * Every piece of state is in the URL and rendered here, so a row is a link and
 * the back button works. The list asks only for the stage being shown.
 */
export default async function ContentPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const stage = parseStage(params.stage);
  const account = first(params.account);
  const itemParam = first(params.item);

  const repositories = await getRepositories();
  const ctx = resolveReadContext();

  // `team_members` belongs to the settings vertical (4.11) and is still read on
  // the raw client here, as it is in the app layout. A page holding both is the
  // accepted intermediate state while the app is part-converted.
  const supabase = await createClient();

  const [cards, counts, { data: teamMembers }, { data: { user } }] = await Promise.all([
    repositories.content.listCards(ctx, { statuses: stageOf(stage).statuses }),
    repositories.content.countByStatus(ctx),
    supabase.from('team_members').select('id, full_name'),
    supabase.auth.getUser(),
  ]);

  // "Mine" is by owner id, from the account join; labels are only for the chips.
  const userId = user?.id ?? null;
  const isMine = (c: (typeof cards.items)[number]) => userId !== null && c.ownerTeamMemberId === userId;
  const mineLabels = new Set(cards.items.filter(isMine).map((c) => accountOwner(c.accountName)));

  // Owners come from the whole stage, so a filter never hides its own chip.
  // The signed-in founder's own label is the "Mine" chip, not a second one.
  const owners = [...new Set(cards.items.map((c) => accountOwner(c.accountName)))]
    .filter((label) => !mineLabels.has(label))
    .sort((a, b) => (a === UNASSIGNED ? 1 : b === UNASSIGNED ? -1 : a.localeCompare(b)));
  const shown =
    account === ALL_ACCOUNTS
      ? cards.items
      : account
        ? cards.items.filter((c) => accountOwner(c.accountName) === account)
        : cards.items.filter(isMine);
  const stories = groupIntoStories(shown);

  // With no item chosen, the first story opens beside the list (desktop only:
  // below 1024px the list shows until a row is tapped).
  // The newsletter run opens in the same pane, read in the browser where it
  // follows the run live.
  const newsletter = itemParam === NEWSLETTER_ITEM;
  // How sent issues did and who joined or left, from what the agents saved.
  const stats = itemParam === NEWSLETTER_STATS_ITEM;
  const pinned = newsletter ? NEWSLETTER_ITEM : stats ? NEWSLETTER_STATS_ITEM : null;
  const selectedSlug = pinned ? null : (itemParam ?? stories[0]?.cards[0].slug ?? null);
  const item = selectedSlug ? await repositories.content.getDetail(ctx, selectedSlug) : null;

  const issueParam = first(params.issue);
  const statsHref = (issue: string | null) => {
    const href = inboxHref({ stage, account, item: NEWSLETTER_STATS_ITEM });
    return issue ? `${href}${href.includes('?') ? '&' : '?'}issue=${encodeURIComponent(issue)}` : href;
  };

  const draft = newsletter ? (
    <NewsletterReview />
  ) : stats ? (
    <NewsletterStats issueId={issueParam} hrefFor={statsHref} />
  ) : item ? (
    <DraftPane
      item={item}
      hrefFor={(slug) => inboxHref({ stage, account, item: slug })}
      afterArchiveHref={inboxHref({ stage, account })}
    />
  ) : (
    <p className={styles.quiet}>{itemParam ? 'This draft is no longer here.' : 'Nothing to show.'}</p>
  );

  return (
    <ContentInbox
      stage={stage}
      counts={counts}
      owners={owners}
      account={account}
      stories={stories}
      selectedSlug={pinned ?? item?.slug ?? null}
      showDraft={itemParam !== null}
      now={ctx.asOf.toISOString()}
      teamMembers={teamMembers || []}
      draft={draft}
    />
  );
}
