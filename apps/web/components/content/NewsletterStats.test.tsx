import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { IssueDetail, IssueList, SubscriberChanges } from './NewsletterStats';
import type { IssueStats } from '@/lib/newsletter/stats';

const now = new Date('2027-01-05T00:12:00Z');
const issue = (over: Partial<IssueStats> = {}): IssueStats => ({
  runId: 'r1',
  publicationName: 'The Treasury Block',
  listId: 9,
  listName: 'The Treasury Block',
  sentAt: '2027-01-04T20:00:00Z',
  sent: 1248,
  delivered: 1240,
  opened: 508,
  clicked: 76,
  bounced: 8,
  blocked: 0,
  spam: 0,
  unsubscribed: 3,
  links: [{ url: 'https://www.theblock.co/post/1', people: 31, clicks: 40 }],
  readError: null,
  readAt: '2027-01-05T00:00:00Z',
  ...over,
});

describe('IssueList', () => {
  it('shows each issue with its click rate first, and marks test sends', () => {
    render(
      <IssueList
        issues={[issue(), issue({ runId: 't', listId: 3, listName: 'Dev Testing', delivered: 2, clicked: 1, opened: 2, sentAt: '2026-12-25T20:00:00Z' })]}
        hrefFor={(id) => `/content?item=newsletter-stats&issue=${id}`}
        now={now}
      />,
    );
    expect(screen.getByText('Read 12 min ago')).toBeTruthy();
    expect(screen.getByText('6.1%')).toBeTruthy();
    expect(screen.getByText('Test send to Dev Testing, 2 delivered')).toBeTruthy();
    expect(screen.getByText('50%')).toBeTruthy();
    expect(screen.queryByText('test')).toBeNull();
    expect(screen.getByRole('link', { name: /5 January 2027/ }).getAttribute('href')).toContain('issue=r1');
  });
  it('says when nothing has been sent', () => {
    render(<IssueList issues={[]} hrefFor={() => ''} now={now} />);
    expect(screen.getByText(/No issues sent yet/)).toBeTruthy();
  });
});

describe('IssueDetail', () => {
  it('shows the four figures and the most clicked links', () => {
    render(<IssueDetail issue={issue()} backHref="/back" now={now} />);
    expect(screen.getByText('76 people')).toBeTruthy();
    expect(screen.getByText('8 bounced')).toBeTruthy();
    expect(screen.getByText('theblock.co/post/1')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Sent issues/ }).getAttribute('href')).toBe('/back');
  });
});

describe('SubscriberChanges', () => {
  it('lists each join and leave by email, with the issue a leave came after', () => {
    render(
      <SubscriberChanges
        issues={[issue()]}
        changes={[
          { listId: 9, email: 'left@x.test', kind: 'left', occurredAt: '2027-01-05T03:00:00Z', listName: 'The Treasury Block' },
          { listId: 9, email: 'new@x.test', kind: 'joined', occurredAt: '2027-01-03T03:00:00Z', listName: 'The Treasury Block' },
        ]}
      />,
    );
    expect(screen.getByText('left@x.test')).toBeTruthy();
    expect(screen.getByText('5 Jan, after the 5 Jan issue')).toBeTruthy();
    expect(screen.getByText('Joined')).toBeTruthy();
  });
});

describe('a leave from the test list', () => {
  it('names the test send it came after', () => {
    render(
      <SubscriberChanges
        issues={[issue({ runId: 't', listId: 3, listName: 'Dev Testing', sentAt: '2026-12-29T04:34:00Z' })]}
        changes={[{ listId: 3, email: 'me@x.test', kind: 'left', occurredAt: '2026-12-29T04:45:00Z', listName: 'Dev Testing' }]}
      />,
    );
    expect(screen.getByText('29 Dec, after the 29 Dec test send')).toBeTruthy();
  });
});
