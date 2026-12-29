import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

// The Minute card's loader reads the server client; the views under test don't.
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));

import { WebsiteTrafficView } from './WebsiteTrafficCard';
import { SubscribersView, changeLine, netChip } from './SubscribersCard';
import { MinuteUsageView, accountRows, activityChip } from './MinuteUsageCard';
import type { ListSummary } from '@/lib/dashboard/mailjetSubscribers';
import type { MinuteUsage } from '@/lib/dashboard/minuteUsage';

const list = (over: Partial<ListSummary> = {}): ListSummary => ({
  name: 'The Treasury Block',
  subscribers: 42,
  joined7d: 3,
  left7d: 1,
  daily: Array.from({ length: 30 }, (_, i) => 30 + i),
  ...over,
});

const usage = (over: Partial<MinuteUsage> = {}): MinuteUsage => ({
  activeSeats: 2,
  signedIn7d: 1,
  signedIn30d: 2,
  latestSignInAt: '2026-12-19T09:59:16Z',
  accountsTotal: 2,
  accountsActive: 0,
  accountsInvited: 2,
  invitesPending: 0,
  prepared30d: 0,
  ...over,
});

describe('WebsiteTrafficView', () => {
  it('shows visitors, the change and the top pages', () => {
    render(
      <WebsiteTrafficView
        configured
        traffic={{
          week: { visitors: 15, pageviews: 40 },
          priorWeek: { visitors: 10, pageviews: 20 },
          daily: Array.from({ length: 30 }, (_, i) => i % 4),
          topPages: [{ path: '/coaching', visitors: 6 }],
        }}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Website' })).toBeInTheDocument();
    expect(screen.getByText('15')).toBeInTheDocument();
    expect(screen.getByText(/40 page views/)).toBeInTheDocument();
    expect(screen.getByText('+50% vs last week')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Top pages this week' })).toHaveTextContent('/coaching');
  });

  it('says when Vercel is not connected, and when a read failed', () => {
    const { rerender } = render(<WebsiteTrafficView traffic={null} configured={false} />);
    expect(screen.getByText('Not connected to Vercel yet')).toBeInTheDocument();
    rerender(<WebsiteTrafficView traffic={null} configured />);
    expect(screen.getByText('Traffic unavailable')).toBeInTheDocument();
  });
});

describe('SubscribersView', () => {
  it('shows each list with its count and this week’s change', () => {
    render(<SubscribersView configured lists={[list(), list({ name: 'Minute waitlist', subscribers: 5, joined7d: 0, left7d: 0 })]} />);
    expect(screen.getByRole('region', { name: 'The Treasury Block' })).toHaveTextContent('42');
    expect(screen.getByRole('region', { name: 'The Treasury Block' })).toHaveTextContent('3 joined, 1 left this week');
    expect(screen.getByRole('region', { name: 'Minute waitlist' })).toHaveTextContent('No change this week');
    expect(screen.getByText('+2 this week')).toBeInTheDocument();
  });

  it('shows the last issue and opens sent issues', () => {
    const lastIssue = {
      runId: 'r1', publicationName: null, listId: 9, listName: 'The Treasury Block', sentAt: '2027-01-04T20:00:00Z',
      sent: 100, delivered: 100, opened: 41, clicked: 6, bounced: 0, blocked: 0, spam: 0, unsubscribed: 0,
      links: [], readError: null, readAt: '2027-01-05T00:00:00Z',
    };
    render(<SubscribersView configured lists={[list()]} lastIssue={lastIssue} />);
    const line = screen.getByRole('link', { name: /Last issue, 5 Jan/ });
    expect(line).toHaveTextContent('6.0% clicked · 41% opened');
    expect(line).toHaveAttribute('href', '/content?stage=published&item=newsletter-stats');
  });

  it('says when Mailjet is not connected', () => {
    render(<SubscribersView lists={null} configured={false} />);
    expect(screen.getByText('Not connected to Mailjet yet')).toBeInTheDocument();
  });
});

describe('subscriber helpers', () => {
  it('nets joins and leaves across lists', () => {
    expect(netChip([list({ joined7d: 1, left7d: 3 })])).toEqual({ label: '-2 this week', color: 'neutral' });
    expect(netChip([list({ joined7d: 2, left7d: 2 })])).toBeNull();
  });

  it('words a list’s change', () => {
    expect(changeLine(list({ joined7d: 2, left7d: 0 }))).toBe('2 joined this week');
    expect(changeLine(list({ joined7d: 0, left7d: 1 }))).toBe('1 left this week');
  });
});

describe('MinuteUsageView', () => {
  it('shows seats signed in this week and the account mix', () => {
    render(<MinuteUsageView usage={usage()} now={new Date('2026-12-23T06:00:00Z')} />);
    expect(screen.getByRole('heading', { name: 'Minute' })).toBeInTheDocument();
    expect(screen.getByText('1 of 2')).toBeInTheDocument();
    expect(screen.getByText(/last sign-in 3 days ago/)).toBeInTheDocument();
    expect(screen.getByText('Accounts invited').nextSibling).toHaveTextContent('2');
    expect(screen.queryByText('Accounts paused or ended')).not.toBeInTheDocument();
    expect(screen.getByText('Active this week')).toBeInTheDocument();
  });

  it('says when usage could not be read', () => {
    render(<MinuteUsageView usage={null} />);
    expect(screen.getByText('Usage unavailable')).toBeInTheDocument();
  });
});

describe('minute helpers', () => {
  it('flags a quiet week only when there are seats', () => {
    expect(activityChip(usage({ signedIn7d: 0 }))).toEqual({ label: 'Quiet this week', color: 'warning' });
    expect(activityChip(usage({ activeSeats: 0, signedIn7d: 0 }))).toBeNull();
  });

  it('counts paused and ended accounts together, in their own row', () => {
    expect(accountRows(usage({ accountsTotal: 4, accountsActive: 1, accountsInvited: 1 }))).toEqual([
      { label: 'Accounts active', value: 1 },
      { label: 'Accounts invited', value: 1 },
      { label: 'Accounts paused or ended', value: 2 },
    ]);
  });
});
