import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';

import { ContentEditor } from './ContentEditor';
import { fakeContentDetail } from '@/test/mocks/repositories';

const updateContentBody = vi.fn((..._args: unknown[]) => Promise.resolve({}));
const updateContentStatus = vi.fn((..._args: unknown[]) => Promise.resolve({}));
const unscheduleContent = vi.fn((..._args: unknown[]) => Promise.resolve({}));
const markContentPosted = vi.fn((..._args: unknown[]) => Promise.resolve({}));
vi.mock('@/app/actions/content', () => ({
  updateContentStatus: (...args: unknown[]) => updateContentStatus(...args),
  updateContentBody: (...args: unknown[]) => updateContentBody(...args),
  scheduleContent: vi.fn(async () => ({})),
  postContentNow: vi.fn(async () => ({})),
  unscheduleContent: (...args: unknown[]) => unscheduleContent(...args),
  markContentPosted: (...args: unknown[]) => markContentPosted(...args),
}));
vi.mock('@platform/ui/ToastProvider', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }),
}));
const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

beforeEach(() => {
  updateContentStatus.mockClear();
  unscheduleContent.mockClear();
  markContentPosted.mockClear();
  router.push.mockClear();
});

// Built from the shared read-model fake so a new field on ContentDetail lands
// here with a sensible default rather than as a compile error in every case.
const baseItem = fakeContentDetail({
  id: '1',
  title: 'Bitcoin treasuries thread',
  type: 'twitter_x',
  status: 'draft',
  body: null,
  isThread: true,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
});

describe('ContentEditor', () => {
  it('renders every segment of a thread, not just the first', () => {
    render(
      <ContentEditor
        item={baseItem}
        threadSegments={[
          { id: 's1', body: 'First post in the thread.' },
          { id: 's2', body: 'Second post in the thread.' },
          { id: 's3', body: 'Third post in the thread.' },
        ]}
      />,
    );

    expect(screen.getByText('First post in the thread.')).toBeInTheDocument();
    expect(screen.getByText('Second post in the thread.')).toBeInTheDocument();
    expect(screen.getByText('Third post in the thread.')).toBeInTheDocument();
    expect(screen.getByText('3 posts', { exact: false })).toBeInTheDocument();
  });

  it('renders a plain textarea for a non-thread item', () => {
    render(
      <ContentEditor
        item={{ ...baseItem, type: 'linkedin', isThread: false, body: 'A single post body.' }}
        threadSegments={[]}
      />,
    );

    expect(screen.getByPlaceholderText('Start writing...')).toHaveValue('A single post body.');
  });

  it('renders a copy button for the draft text', () => {
    render(
      <ContentEditor
        item={{ ...baseItem, type: 'linkedin', isThread: false, body: 'A single post body.' }}
        threadSegments={[]}
      />,
    );

    expect(screen.getByRole('button', { name: 'Copy text' })).toBeInTheDocument();
  });

  it('shows a Save button once the body is edited, wired to updateContentBody', async () => {
    render(
      <ContentEditor
        item={{ ...baseItem, type: 'linkedin', isThread: false, body: 'Original.' }}
        threadSegments={[]}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Start writing...'), {
      target: { value: 'Edited body.' },
    });
    const save = screen.getByRole('button', { name: 'Save' });
    fireEvent.click(save);
    expect(updateContentBody).toHaveBeenCalledWith('1', { body: 'Edited body.' });
  });

  it('shows the char limit and an over-limit warning for LinkedIn drafts', () => {
    render(
      <ContentEditor
        item={{ ...baseItem, type: 'linkedin', isThread: false, body: 'x'.repeat(120) }}
        threadSegments={[]}
        maxChars={100}
      />,
    );

    expect(screen.getByText('120 / 100 chars', { exact: false })).toBeInTheDocument();
    expect(screen.getByText(/cannot be published until shortened/)).toBeInTheDocument();
  });

  it('previews the pre-fold hook and warns about markdown for long LinkedIn drafts', () => {
    const body = `**Bold claim.** ${'y'.repeat(300)}`;
    render(
      <ContentEditor
        item={{ ...baseItem, type: 'linkedin', isThread: false, body }}
        threadSegments={[]}
        maxChars={3000}
      />,
    );

    expect(screen.getByText(/Markdown does not render on LinkedIn/)).toBeInTheDocument();
    expect(screen.getByText(/see\s?more/i, { exact: false })).toBeInTheDocument();
  });

  it('draws the fold over the text and never inserts it into the value', () => {
    const body = `${'word '.repeat(50)}tail`;
    render(
      <ContentEditor
        item={{ ...baseItem, type: 'linkedin', isThread: false, body }}
        threadSegments={[]}
        maxChars={3000}
      />,
    );

    expect(screen.getByRole('textbox', { name: 'Post text' })).toHaveValue(body);
    // Char 210 starts a word, so the fold breaks at the space before it.
    expect(screen.getByText(/folds at 209/)).toBeInTheDocument();
  });

  it('draws no fold on a short post or an X post', () => {
    const { rerender } = render(
      <ContentEditor item={{ ...baseItem, type: 'linkedin', isThread: false, body: 'Short.' }} threadSegments={[]} />,
    );
    expect(screen.queryByText(/see more/i)).not.toBeInTheDocument();

    rerender(
      <ContentEditor
        item={{ ...baseItem, type: 'twitter_x', isThread: false, body: 'y '.repeat(200) }}
        threadSegments={[]}
      />,
    );
    expect(screen.queryByText(/see more/i)).not.toBeInTheDocument();
  });

  it('offers Schedule and Post now on a LinkedIn draft, with no approve step before it', () => {
    render(
      <ContentEditor
        item={{ ...baseItem, type: 'linkedin', isThread: false, body: 'Post.', status: 'draft' }}
        threadSegments={[]}
      />,
    );

    expect(screen.getByRole('button', { name: 'Schedule' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Post now' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Approve|Submit for review|Mark published/ })).not.toBeInTheDocument();
  });

  it('says what the empty schedule field is for, and drops the hint once a time is picked', () => {
    const { container } = render(
      <ContentEditor
        item={{ ...baseItem, type: 'linkedin', isThread: false, body: 'Post.', status: 'draft' }}
        threadSegments={[]}
      />,
    );

    expect(screen.getByText('Pick a date and time')).toBeInTheDocument();
    const input = container.querySelector('input[type="datetime-local"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '2026-12-30T09:00' } });
    expect(screen.queryByText('Pick a date and time')).not.toBeInTheDocument();
  });

  it('offers Mark posted on a draft the poller does not publish', () => {
    render(
      <ContentEditor
        item={{ ...baseItem, type: 'newsletter', isThread: false, body: 'Post.', status: 'draft' }}
        threadSegments={[]}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Schedule' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mark posted' }));
    expect(markContentPosted).toHaveBeenCalledWith('1');
  });

  it('keeps a scheduled post read-only, with Unschedule and reschedule', () => {
    render(
      <ContentEditor
        item={{
          ...baseItem,
          type: 'linkedin',
          isThread: false,
          body: 'Post.',
          status: 'scheduled',
          scheduledFor: '2026-12-10T00:00:00Z',
        }}
        threadSegments={[]}
      />,
    );

    expect(screen.getByPlaceholderText('Start writing...')).toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: 'Reschedule' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Unschedule' }));
    expect(unscheduleContent).toHaveBeenCalledWith('1');
  });

  it('names who signed it off and when', () => {
    render(
      <ContentEditor
        item={{
          ...baseItem,
          isThread: false,
          body: 'Post.',
          status: 'scheduled',
          approvedBy: 'tm-2',
          approvedByName: 'Sam Lee',
          approvedAt: '2026-11-30T19:40:00Z',
        }}
        threadSegments={[]}
      />,
    );

    expect(screen.getByText(/Signed off by Sam Lee/)).toBeInTheDocument();
    expect(screen.getByText('1 Dec, 06:40')).toBeInTheDocument();
  });

  it('surfaces a publish error for a held scheduled post', () => {
    render(
      <ContentEditor
        item={{
          ...baseItem,
          type: 'linkedin',
          isThread: false,
          body: 'Post.',
          status: 'scheduled',
          publishError: 'LinkedIn token has expired — reconnect it in Settings',
        }}
        threadSegments={[]}
      />,
    );

    expect(screen.getByText(/token has expired/)).toBeInTheDocument();
  });

  it('shows the feedback box only for drafts linked to a social account', () => {
    const { rerender } = render(
      <ContentEditor
        item={{ ...baseItem, isThread: false, body: 'Post.', socialAccountId: 'acc-li' }}
        threadSegments={[]}
      />,
    );
    expect(screen.getByRole('button', { name: 'Save feedback' })).toBeInTheDocument();

    rerender(
      <ContentEditor
        item={{ ...baseItem, isThread: false, body: 'Post.', socialAccountId: null }}
        threadSegments={[]}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Save feedback' })).not.toBeInTheDocument();
  });

  it('names who drafted it, when, and Lex’s verdict in one line', () => {
    render(
      <ContentEditor
        item={{
          ...baseItem,
          isThread: false,
          body: 'Post.',
          source: 'charlie',
          complianceStatus: 'cleared',
          createdAt: '2026-11-29T19:40:00Z',
        }}
        threadSegments={[]}
      />,
    );

    expect(screen.getByText(/Drafted by Charlie/)).toHaveTextContent(
      'Drafted by Charlie · 30 Nov, 06:40 · Lex: cleared',
    );
  });

  it('names the source in place of Charlie, and leaves Lex out when unchecked', () => {
    render(
      <ContentEditor
        item={{ ...baseItem, isThread: false, body: 'Post.', source: 'manual', complianceStatus: null }}
        threadSegments={[]}
      />,
    );

    expect(screen.getByText(/Written by hand/)).not.toHaveTextContent('Lex');
    expect(screen.queryByText(/Charlie/)).not.toBeInTheDocument();
  });

  it('says why Lex flagged a draft', () => {
    render(
      <ContentEditor
        item={{
          ...baseItem,
          isThread: false,
          body: 'Post.',
          complianceStatus: 'flagged',
          complianceRationale: 'Tells the reader what to do with cash.',
        }}
        threadSegments={[]}
      />,
    );

    expect(screen.getByText(/Lex: flagged/)).toBeInTheDocument();
    expect(screen.getByText('Lex flagged this: Tells the reader what to do with cash.')).toBeInTheDocument();
  });

  it('shows the post as the feed would: account, platform, then the text and the image', () => {
    render(
      <ContentEditor
        item={{
          ...baseItem,
          type: 'linkedin',
          isThread: false,
          body: 'Post.',
          accountName: 'Chris (LinkedIn)',
          platform: 'linkedin',
        }}
        threadSegments={[]}
        imagePreview={{ url: 'https://example.test/i.png', alt: 'A linocut of a pier.' }}
      />,
    );

    expect(screen.getByText('Chris')).toBeInTheDocument();
    expect(screen.getByText('LinkedIn')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'A linocut of a pier.' })).toHaveAttribute(
      'src',
      'https://example.test/i.png',
    );
  });

  it('offers a tab per variant of the story, marking this one', () => {
    render(
      <ContentEditor
        item={{ ...baseItem, slug: 'bhutan-li', isThread: false, body: 'Post.' }}
        threadSegments={[]}
        variants={[
          { slug: 'bhutan-li', label: 'Chris · LinkedIn', href: '/content?item=bhutan-li' },
          { slug: 'bhutan-x', label: 'Chris · X', href: '/content?item=bhutan-x' },
        ]}
      />,
    );

    const tabs = within(screen.getByRole('navigation', { name: 'Variant' }));
    expect(tabs.getByRole('link', { name: 'Chris · LinkedIn' })).toHaveAttribute('aria-current', 'page');
    expect(tabs.getByRole('link', { name: 'Chris · X' })).toHaveAttribute('href', '/content?item=bhutan-x');
  });

  it('hides the variant switch for a draft with no siblings', () => {
    render(
      <ContentEditor
        item={{ ...baseItem, slug: 'solo', isThread: false, body: 'Post.' }}
        threadSegments={[]}
        variants={[{ slug: 'solo', label: 'Chris · LinkedIn', href: '/content?item=solo' }]}
      />,
    );

    expect(screen.queryByRole('navigation', { name: 'Variant' })).not.toBeInTheDocument();
  });

  it('puts Archive, Copy and the primary action in the one action group the phone bar uses', () => {
    render(
      <ContentEditor
        item={{ ...baseItem, type: 'blog', isThread: false, body: 'Post.', status: 'draft' }}
        threadSegments={[]}
      />,
    );

    const bar = within(screen.getByRole('group', { name: 'Draft actions' }));
    expect(bar.getByRole('button', { name: 'Archive' })).toBeInTheDocument();
    expect(bar.getByRole('button', { name: /Copy/ })).toBeInTheDocument();
    expect(bar.getByRole('button', { name: 'Mark posted' })).toBeInTheDocument();
    // Rendered once, placed by CSS: never a second copy of each button.
    expect(screen.getAllByRole('button', { name: 'Mark posted' })).toHaveLength(1);
  });

  it('archives the draft and returns to the list when told where', async () => {
    render(
      <ContentEditor
        item={{ ...baseItem, isThread: false, body: 'Post.' }}
        threadSegments={[]}
        afterArchiveHref="/content?account=Chris"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));

    expect(updateContentStatus).toHaveBeenCalledWith('1', 'archived');
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/content?account=Chris'));
  });

  it('stays on the draft after archiving when there is nowhere to return to', async () => {
    render(<ContentEditor item={{ ...baseItem, isThread: false, body: 'Post.' }} threadSegments={[]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));

    await waitFor(() => expect(updateContentStatus).toHaveBeenCalledWith('1', 'archived'));
    expect(router.push).not.toHaveBeenCalled();
  });

  it('offers Restore, not Archive, on an archived draft', () => {
    render(
      <ContentEditor item={{ ...baseItem, isThread: false, body: 'Post.', status: 'archived' }} threadSegments={[]} />,
    );

    expect(screen.queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    expect(updateContentStatus).toHaveBeenCalledWith('1', 'draft');
  });

  it('folds the side column into closed disclosure rows that open on tap', () => {
    render(
      <ContentEditor
        item={{ ...baseItem, isThread: false, body: 'Post.', socialAccountId: 'acc-li' }}
        threadSegments={[]}
      />,
    );

    const row = screen.getByRole('button', { name: /Feedback for Charlie/ });
    expect(row).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(row);
    expect(row).toHaveAttribute('aria-expanded', 'true');
  });

  describe('ownership', () => {
    // Sam's LinkedIn post, with an image slot, feedback and a schedule panel to hide.
    const samsPost = {
      ...baseItem,
      type: 'linkedin',
      isThread: false,
      body: 'Post.',
      status: 'draft' as const,
      socialAccountId: 'acc-sam',
      accountName: 'Sam (LinkedIn)',
      ownerTeamMemberId: 'tm-sam',
      ownerName: 'Sam Lee',
    };

    it('gives a non-owner Copy only, a read-only body and one note saying why', () => {
      render(
        <ContentEditor
          item={samsPost}
          threadSegments={[]}
          currentUserId="tm-alex"
          imageSlot={<div>image controls</div>}
        />,
      );

      const bar = within(screen.getByRole('group', { name: 'Draft actions' }));
      expect(bar.getAllByRole('button').map((b) => b.textContent)).toEqual(['Copy text']);
      expect(screen.getByPlaceholderText('Start writing...')).toHaveAttribute('readonly');
      // Hidden, not disabled.
      expect(screen.queryByRole('button', { name: 'Schedule' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Save feedback' })).not.toBeInTheDocument();
      expect(screen.queryByText('image controls')).not.toBeInTheDocument();
      expect(
        screen.getByText('Sam’s post. You can read and copy it; only Sam can edit or schedule it.'),
      ).toBeInTheDocument();
    });

    it('gives the owner the full controls and no note', () => {
      render(<ContentEditor item={samsPost} threadSegments={[]} currentUserId="tm-sam" />);

      expect(screen.getByRole('button', { name: 'Schedule' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Archive' })).toBeInTheDocument();
      expect(screen.getByPlaceholderText('Start writing...')).not.toHaveAttribute('readonly');
      expect(screen.queryByText(/You can read and copy it/)).not.toBeInTheDocument();
    });

    it.each(['tm-sam', 'tm-alex'])('gives %s the full controls on a company post', (user) => {
      render(
        <ContentEditor
          item={{ ...samsPost, accountName: 'BTS (LinkedIn)', ownerTeamMemberId: null, ownerName: null }}
          threadSegments={[]}
          currentUserId={user}
        />,
      );

      expect(screen.getByRole('button', { name: 'Schedule' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Save feedback' })).toBeInTheDocument();
      expect(screen.queryByText(/You can read and copy it/)).not.toBeInTheDocument();
    });
  });
});
