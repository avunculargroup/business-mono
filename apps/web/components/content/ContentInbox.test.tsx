import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ContentInbox, type ContentInboxProps } from './ContentInbox';
import { updateContentStatus } from '@/app/actions/content';
import { groupIntoStories } from '@/lib/content/stories';
import { fakeContentCard } from '@/test/mocks/repositories';

// The inbox renders interactive children that pull in realtime, toasts and
// server actions. Stub them so this stays a unit on the list.
vi.mock('@/app/actions/content', () => ({
  updateContentStatus: vi.fn(async () => ({ success: true })),
}));
vi.mock('./NewsletterInboxRow', () => ({ NewsletterInboxRow: () => <p>Newsletter run row</p> }));
vi.mock('./NewsletterRunProvider', () => ({
  NewsletterRunProvider: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('./RunNewsletterModal', () => ({ RunNewsletterModal: () => null }));
vi.mock('./ContentForm', () => ({ ContentForm: () => null }));

// 07:00 Wed 2 Dec 2026 in Melbourne.
const NOW = '2026-12-01T20:00:00Z';

const bhutanLi = fakeContentCard({
  id: 'li-1',
  slug: 'bhutan-li',
  title: "Bhutan's bitcoin treasury",
  newsItemId: 'story-bhutan',
  accountName: 'Chris (LinkedIn)',
  platform: 'linkedin',
  excerpt: 'Bhutan mined bitcoin with excess hydropower.',
  createdAt: '2026-12-01T19:40:00Z',
  hasImage: true,
});
const bhutanX = fakeContentCard({
  ...bhutanLi,
  id: 'x-1',
  slug: 'bhutan-x',
  type: 'twitter_x',
  accountName: 'Chris (X)',
  platform: 'twitter_x',
});
const fed = fakeContentCard({
  id: 'li-2',
  slug: 'fed-li',
  title: 'Fed reinvestment decline',
  newsItemId: 'story-fed',
  accountName: 'Chris (LinkedIn)',
  platform: 'linkedin',
  excerpt: 'The New York Fed scheduled $14 billion.',
  createdAt: '2026-11-30T19:40:00Z',
});
const older = fakeContentCard({
  id: 'idea-1',
  slug: 'an-idea',
  title: 'Reconciliation cycles',
  status: 'idea',
  newsItemId: null,
  createdAt: '2026-11-28T00:00:00Z',
  excerpt: null,
});

function renderInbox(overrides: Partial<ContentInboxProps> = {}) {
  const props: ContentInboxProps = {
    stage: 'draft',
    counts: { idea: 1, draft: 574, scheduled: 1, archived: 78 },
    owners: ['Chris', 'Unassigned'],
    account: null,
    stories: groupIntoStories([bhutanLi, bhutanX, fed, older]),
    selectedSlug: 'bhutan-li',
    showDraft: false,
    now: NOW,
    teamMembers: [],
    draft: <div data-testid="draft-pane">The draft</div>,
    ...overrides,
  };
  return render(<ContentInbox {...props} />);
}

beforeEach(() => {
  vi.mocked(updateContentStatus).mockClear();
});

describe('ContentInbox stage tabs', () => {
  it('links every stage with its count, ideas counted with drafts', () => {
    renderInbox();
    const tabs = within(screen.getByRole('navigation', { name: 'Stage' }));

    expect(tabs.getByRole('link', { name: 'Drafts 575' })).toHaveAttribute('href', '/content');
    expect(tabs.getByRole('link', { name: 'Scheduled 1' })).toHaveAttribute('href', '/content?stage=scheduled');
    expect(tabs.getByRole('link', { name: 'Published 0' })).toBeInTheDocument();
    expect(tabs.getByRole('link', { name: 'Archive 78' })).toBeInTheDocument();
  });

  it('has no Review tab', () => {
    renderInbox();
    const tabs = within(screen.getByRole('navigation', { name: 'Stage' }));

    expect(tabs.getAllByRole('link').map((l) => l.textContent?.replace(/\s*\d+$/, ''))).toEqual([
      'Drafts',
      'Scheduled',
      'Published',
      'Archive',
    ]);
  });

  it('marks the current stage and keeps the owner filter across tabs', () => {
    renderInbox({ stage: 'scheduled', account: 'Chris' });
    const tabs = within(screen.getByRole('navigation', { name: 'Stage' }));

    expect(tabs.getByRole('link', { name: /Scheduled/ })).toHaveAttribute('aria-current', 'page');
    expect(tabs.getByRole('link', { name: /Drafts/ })).not.toHaveAttribute('aria-current');
    expect(tabs.getByRole('link', { name: /Archive/ })).toHaveAttribute('href', '/content?stage=archive&account=Chris');
  });
});

describe('ContentInbox newsletter row', () => {
  it('shows the waiting newsletter run on Drafts only', () => {
    renderInbox();
    expect(screen.getByText('Newsletter run row')).toBeInTheDocument();
  });

  it.each(['scheduled', 'published', 'archive'] as const)('leaves it off the %s tab', (stage) => {
    renderInbox({ stage });
    expect(screen.queryByText('Newsletter run row')).not.toBeInTheDocument();
  });
});

describe('ContentInbox owner filter', () => {
  it('defaults to Mine, then one chip per other owner, then All, linking with the stage kept', () => {
    renderInbox({ stage: 'scheduled' });
    const owners = within(screen.getByRole('navigation', { name: 'Account' }));

    expect(owners.getAllByRole('link').map((l) => l.textContent)).toEqual(['Mine', 'Chris', 'Unassigned', 'All']);
    expect(owners.getByRole('link', { name: 'Mine' })).toHaveAttribute('aria-current', 'true');
    expect(owners.getByRole('link', { name: 'Mine' })).toHaveAttribute('href', '/content?stage=scheduled');
    expect(owners.getByRole('link', { name: 'Chris' })).toHaveAttribute('href', '/content?stage=scheduled&account=Chris');
    expect(owners.getByRole('link', { name: 'Unassigned' })).toHaveAttribute(
      'href',
      '/content?stage=scheduled&account=Unassigned',
    );
    expect(owners.getByRole('link', { name: 'All' })).toHaveAttribute('href', '/content?stage=scheduled&account=all');
  });

  it('marks All when every account is shown', () => {
    renderInbox({ account: 'all' });

    expect(
      within(screen.getByRole('navigation', { name: 'Account' })).getByRole('link', { name: 'All' }),
    ).toHaveAttribute('aria-current', 'true');
  });

  it('marks the active owner and carries it into row links', () => {
    renderInbox({ account: 'Chris' });

    expect(
      within(screen.getByRole('navigation', { name: 'Account' })).getByRole('link', { name: 'Chris' }),
    ).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('link', { name: /Fed reinvestment decline/ })).toHaveAttribute(
      'href',
      '/content?account=Chris&item=fed-li',
    );
  });
});

describe('ContentInbox stories', () => {
  it('shows a story once with a chip per variant', () => {
    renderInbox();

    const row = screen.getByRole('link', { name: /Bhutan's bitcoin treasury/ });
    expect(within(row).getByText('Chris · LinkedIn')).toBeInTheDocument();
    expect(within(row).getByText('Chris · X')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Bhutan's bitcoin treasury/ })).toHaveLength(1);
    expect(within(row).getByText('Bhutan mined bitcoin with excess hydropower.')).toBeInTheDocument();
  });

  it('heads stories by Melbourne day', () => {
    renderInbox();

    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Yesterday' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Sat 28 Nov' })).toBeInTheDocument();
  });

  it('marks only today’s stories as new, and shows age and image', () => {
    renderInbox();

    const today = screen.getByRole('link', { name: /Bhutan/ });
    const yesterday = screen.getByRole('link', { name: /Fed reinvestment/ });
    expect(within(today).getByText(/New today/)).toBeInTheDocument();
    expect(within(yesterday).queryByText(/New today/)).not.toBeInTheDocument();
    expect(within(today).getByText('20m')).toBeInTheDocument();
    expect(within(today).getByRole('img', { name: 'Has an image' })).toBeInTheDocument();
    expect(within(yesterday).queryByRole('img', { name: 'Has an image' })).not.toBeInTheDocument();
  });

  it('chips an idea sitting in Drafts', () => {
    renderInbox();

    expect(within(screen.getByRole('link', { name: /Reconciliation cycles/ })).getByText('Idea')).toBeInTheDocument();
  });

  it('marks the open story as current', () => {
    renderInbox({ selectedSlug: 'bhutan-x' });

    expect(screen.getByRole('link', { name: /Bhutan/ })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('link', { name: /Fed/ })).not.toHaveAttribute('aria-current');
  });

  it('renders the draft pane with a back link that drops the item', () => {
    renderInbox({ stage: 'scheduled', account: 'Chris', showDraft: true });

    expect(screen.getByTestId('draft-pane')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Scheduled' })).toHaveAttribute('href', '/content?stage=scheduled&account=Chris');
  });

  it('shows a quiet line for an empty stage', () => {
    renderInbox({ stage: 'scheduled', stories: [], owners: [], counts: { draft: 3 } });

    expect(screen.getByText('Nothing scheduled.')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Account' })).not.toBeInTheDocument();
  });

  it('offers no drag handles and no restore outside the archive', () => {
    const { container } = renderInbox();

    expect(container.querySelector('[draggable="true"]')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Restore' })).not.toBeInTheDocument();
  });
});

describe('ContentInbox archive', () => {
  it('restores every variant of a story to draft', async () => {
    const user = userEvent.setup();
    renderInbox({
      stage: 'archive',
      stories: groupIntoStories([
        { ...bhutanLi, status: 'archived' },
        { ...bhutanX, status: 'archived' },
      ]),
    });

    await user.click(screen.getByRole('button', { name: 'Restore' }));

    expect(updateContentStatus).toHaveBeenCalledWith('li-1', 'draft');
    expect(updateContentStatus).toHaveBeenCalledWith('x-1', 'draft');
  });

  it('says why a restore failed', async () => {
    vi.mocked(updateContentStatus).mockResolvedValueOnce({ error: 'Not allowed' } as never);
    const user = userEvent.setup();
    renderInbox({ stage: 'archive', stories: groupIntoStories([{ ...fed, status: 'archived' }]) });

    await user.click(screen.getByRole('button', { name: 'Restore' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Not allowed');
  });
});
