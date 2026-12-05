import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createFakeRepositories,
  fakePublishGate,
  type FakeRepositories,
} from '@/test/mocks/repositories';

const { revalidatePath } = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath }));

// Converted to the seam in vertical 4.3a. The compliance-reset cases moved to
// the adapter, where that invariant now lives. What is left here is the rules
// and their wording — which is the half that belongs in the app, because a
// director reads these sentences.
let repositories: FakeRepositories;
let authed: boolean;
/** The signed-in team member. tm-1 owns "Alex (LinkedIn)"; tm-2 is the other founder. */
let userId: string;

vi.mock('@/lib/action', () => ({
  getAuthedRepositories: vi.fn(async () =>
    authed
      ? { ok: true, repositories, user: { id: userId } }
      : { ok: false, error: 'You need to be signed in to do that.' },
  ),
}));

import {
  updateContentBody,
  scheduleContent,
  postContentNow,
  updateContentStatus,
  unscheduleContent,
  markContentPosted,
  createContent,
} from './content';

beforeEach(() => {
  repositories = createFakeRepositories();
  authed = true;
  userId = 'tm-1';
  revalidatePath.mockClear();
});

/** An edit guard: a draft on nobody's account unless overridden. */
function guard(overrides: Record<string, unknown> = {}) {
  return {
    status: 'draft',
    isThread: false,
    isPublishLocked: false,
    ownerTeamMemberId: null,
    ownerName: null,
    ...overrides,
  };
}

/** Alex's own post. */
const ALEX = { ownerTeamMemberId: 'tm-1', ownerName: 'Alex Rivera' };

describe('updateContentBody', () => {
  it('saves the edit and revalidates both surfaces', async () => {
    const result = await updateContentBody('c1', { title: 'A title', body: 'Edited.' });

    expect(result).toEqual({ success: true });
    expect(repositories.content.updateBody).toHaveBeenCalledWith('c1', {
      title: 'A title',
      body: 'Edited.',
    });
    expect(revalidatePath).toHaveBeenCalledWith('/content');
    expect(revalidatePath).toHaveBeenCalledWith('/content/c1');
  });

  it('says so when the item is gone', async () => {
    repositories.content.getEditGuard.mockResolvedValueOnce(null);

    expect(await updateContentBody('c1', { body: 'x' })).toEqual({
      error: 'Content item not found.',
    });
    expect(repositories.content.updateBody).not.toHaveBeenCalled();
  });

  it('lets the owner edit their own post', async () => {
    repositories.content.getEditGuard.mockResolvedValueOnce(guard(ALEX));

    expect(await updateContentBody('c1', { body: 'x' })).toEqual({ success: true });
  });

  it("refuses the other founder, naming the owner", async () => {
    userId = 'tm-2';
    repositories.content.getEditGuard.mockResolvedValueOnce(guard(ALEX));

    expect(await updateContentBody('c1', { body: 'x' })).toEqual({
      error: 'Only Alex can change this post.',
    });
    expect(repositories.content.updateBody).not.toHaveBeenCalled();
  });

  it('lets either founder edit an unassigned or company post', async () => {
    userId = 'tm-2';

    expect(await updateContentBody('c1', { body: 'x' })).toEqual({ success: true });
  });

  it('keeps a scheduled post read-only until it is unscheduled', async () => {
    repositories.content.getEditGuard.mockResolvedValueOnce(guard({ status: 'scheduled' }));

    expect(await updateContentBody('c1', { body: 'x' })).toEqual({
      error: 'Unschedule the post before editing it.',
    });
    expect(repositories.content.updateBody).not.toHaveBeenCalled();
  });

  it.each([
    ['published', 'Published content can no longer be edited.'],
    ['archived', 'Published content can no longer be edited.'],
  ])('refuses to edit %s content', async (status, message) => {
    repositories.content.getEditGuard.mockResolvedValueOnce(guard({ status }));

    expect(await updateContentBody('c1', { body: 'x' })).toEqual({ error: message });
    expect(repositories.content.updateBody).not.toHaveBeenCalled();
  });

  it('refuses to edit while the publisher holds the row', async () => {
    repositories.content.getEditGuard.mockResolvedValueOnce(guard({ isPublishLocked: true }));

    expect(await updateContentBody('c1', { body: 'x' })).toEqual({
      error: 'This post is being published right now and cannot be edited.',
    });
  });

  it('sends thread edits to the per-segment editor', async () => {
    repositories.content.getEditGuard.mockResolvedValueOnce(guard({ isThread: true }));

    expect(await updateContentBody('c1', { body: 'x' })).toEqual({
      error: 'Thread segments are edited per segment, not here.',
    });
  });
});

describe('scheduleContent', () => {
  const when = '2026-09-01T09:00:00.000Z';

  it('schedules a cleared, connected LinkedIn draft — scheduling is the sign-off', async () => {
    const result = await scheduleContent('c1', when);

    expect(result).toEqual({ success: true });
    // The repository stamps approved_by from the bound principal (the caller).
    expect(repositories.content.schedule).toHaveBeenCalledWith('c1', new Date(when));
  });

  it('needs no prior approval: an unsigned draft can be scheduled', async () => {
    repositories = createFakeRepositories({ publishGate: fakePublishGate({ approvedBy: null }) });

    expect(await scheduleContent('c1', when)).toEqual({ success: true });
  });

  it('refuses a date it cannot read, before touching the repository', async () => {
    expect(await scheduleContent('c1', 'not a date')).toEqual({
      error: 'Pick a valid date and time.',
    });
    expect(repositories.content.getPublishGate).not.toHaveBeenCalled();
  });

  it('says so when the item is gone', async () => {
    repositories = createFakeRepositories({ publishGate: null });

    expect(await scheduleContent('c1', when)).toEqual({ error: 'Content item not found.' });
  });

  it("refuses the other founder's post", async () => {
    userId = 'tm-2';
    repositories = createFakeRepositories({ publishGate: fakePublishGate(ALEX) });

    expect(await scheduleContent('c1', when)).toEqual({ error: 'Only Alex can change this post.' });
    expect(repositories.content.schedule).not.toHaveBeenCalled();
  });

  it('lets either founder schedule a company post', async () => {
    userId = 'tm-2';
    repositories = createFakeRepositories({
      publishGate: fakePublishGate({ socialAccountId: 'acc-company', ownerTeamMemberId: null }),
    });

    expect(await scheduleContent('c1', when)).toEqual({ success: true });
    expect(repositories.content.schedule).toHaveBeenCalled();
  });

  // One case per rule, each breaking exactly one field of an otherwise valid
  // gate — so a rule that stops firing shows up as its own failure.
  it.each([
    [
      { type: 'blog' },
      'Only LinkedIn posts can be scheduled for API publishing.',
    ],
    [{ status: 'published' as const }, 'Only a draft can be scheduled.'],
    [{ status: 'idea' as const }, 'Only a draft can be scheduled.'],
    [{ complianceStatus: 'flagged' }, 'Compliance review has not cleared this post.'],
    [{ complianceStatus: 'pending' }, 'Compliance review has not cleared this post.'],
    [{ isThread: true }, 'Threads are not supported on LinkedIn.'],
    [{ body: '   ' }, 'The post body is empty.'],
    [{ socialAccountId: null }, 'Link the post to a social account first.'],
    [
      { credentialExpiresAt: null },
      'The LinkedIn account is not connected — connect it in Settings → Integrations.',
    ],
    [
      { credentialExpiresAt: new Date(Date.now() - 1000).toISOString() },
      'The LinkedIn token has expired — reconnect it in Settings → Integrations.',
    ],
  ])('refuses %o', async (broken, message) => {
    repositories = createFakeRepositories({ publishGate: fakePublishGate(broken) });

    expect(await scheduleContent('c1', when)).toEqual({ error: message });
    expect(repositories.content.schedule).not.toHaveBeenCalled();
  });

  it('accepts an overridden Lex verdict', async () => {
    repositories = createFakeRepositories({ publishGate: fakePublishGate({ complianceStatus: 'overridden' }) });

    expect(await scheduleContent('c1', when)).toEqual({ success: true });
  });

  it('refuses an over-length body and says by how much', async () => {
    repositories = createFakeRepositories({
      publishGate: fakePublishGate({ body: 'x'.repeat(3001), maxChars: 3000 }),
    });

    expect(await scheduleContent('c1', when)).toEqual({
      error: 'The post is 3001 characters — LinkedIn allows 3000.',
    });
  });

  it('allows a long post when the platform publishes no limit', async () => {
    // `max_chars` is null for a platform that does not declare one; treating
    // that as zero would block every post on it.
    repositories = createFakeRepositories({
      publishGate: fakePublishGate({ body: 'x'.repeat(9000), maxChars: null }),
    });

    expect(await scheduleContent('c1', when)).toEqual({ success: true });
  });

  it('lets an already-scheduled post be re-scheduled', async () => {
    repositories = createFakeRepositories({ publishGate: fakePublishGate({ status: 'scheduled' }) });

    expect(await scheduleContent('c1', when)).toEqual({ success: true });
  });

  it('surfaces a humane error when the write fails', async () => {
    repositories.content.schedule.mockRejectedValueOnce({
      code: '42501',
      message: 'new row violates row-level security policy',
    });

    expect(await scheduleContent('c1', when)).toEqual({
      error: "You don't have permission to do that.",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe('postContentNow', () => {
  it('schedules for now', async () => {
    const before = Date.now();

    expect(await postContentNow('c1')).toEqual({ success: true });

    const [, when] = repositories.content.schedule.mock.calls[0] as [string, Date];
    expect(when.getTime()).toBeGreaterThanOrEqual(before);
    expect(when.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("refuses the other founder's post", async () => {
    userId = 'tm-2';
    repositories = createFakeRepositories({ publishGate: fakePublishGate(ALEX) });

    expect(await postContentNow('c1')).toEqual({ error: 'Only Alex can change this post.' });
    expect(repositories.content.schedule).not.toHaveBeenCalled();
  });
});

describe('unscheduleContent', () => {
  it('returns a scheduled post to draft, clearing the sign-off', async () => {
    repositories.content.getEditGuard.mockResolvedValueOnce(guard({ ...ALEX, status: 'scheduled' }));

    expect(await unscheduleContent('c1')).toEqual({ success: true });
    expect(repositories.content.unschedule).toHaveBeenCalledWith('c1');
    expect(revalidatePath).toHaveBeenCalledWith('/content/c1');
  });

  it("refuses the other founder's post", async () => {
    userId = 'tm-2';
    repositories.content.getEditGuard.mockResolvedValueOnce(guard({ ...ALEX, status: 'scheduled' }));

    expect(await unscheduleContent('c1')).toEqual({ error: 'Only Alex can change this post.' });
    expect(repositories.content.unschedule).not.toHaveBeenCalled();
  });

  it('refuses a post that is not scheduled', async () => {
    expect(await unscheduleContent('c1')).toEqual({ error: 'This post is not scheduled.' });
  });

  it('refuses while the publisher holds the row', async () => {
    repositories.content.getEditGuard.mockResolvedValueOnce(guard({ status: 'scheduled', isPublishLocked: true }));

    expect(await unscheduleContent('c1')).toEqual({
      error: 'This post is being published right now and cannot be unscheduled.',
    });
  });
});

describe('markContentPosted', () => {
  it.each(['twitter_x', 'newsletter', 'email', 'blog'])('records a cleared %s draft as posted', async (type) => {
    repositories = createFakeRepositories({ publishGate: fakePublishGate({ type }) });

    expect(await markContentPosted('c1')).toEqual({ success: true });
    expect(repositories.content.markPosted).toHaveBeenCalledWith('c1');
  });

  it("refuses the other founder's post", async () => {
    userId = 'tm-2';
    repositories = createFakeRepositories({ publishGate: fakePublishGate({ ...ALEX, type: 'twitter_x' }) });

    expect(await markContentPosted('c1')).toEqual({ error: 'Only Alex can change this post.' });
    expect(repositories.content.markPosted).not.toHaveBeenCalled();
  });

  it.each([
    [{ type: 'linkedin' }, 'LinkedIn posts are published by scheduling them.'],
    [{ type: 'blog', status: 'published' as const }, 'Only a draft can be marked posted.'],
    [{ type: 'blog', complianceStatus: 'flagged' }, 'Compliance review has not cleared this post.'],
  ])('refuses %o', async (broken, message) => {
    repositories = createFakeRepositories({ publishGate: fakePublishGate(broken) });

    expect(await markContentPosted('c1')).toEqual({ error: message });
    expect(repositories.content.markPosted).not.toHaveBeenCalled();
  });

  it('says so when the item is gone', async () => {
    repositories = createFakeRepositories({ publishGate: null });

    expect(await markContentPosted('c1')).toEqual({ error: 'Content item not found.' });
  });
});

describe('updateContentStatus', () => {
  it('archives a draft and revalidates the board', async () => {
    expect(await updateContentStatus('c1', 'archived')).toEqual({ success: true });
    expect(repositories.content.setStatus).toHaveBeenCalledWith('c1', 'archived');
    expect(revalidatePath).toHaveBeenCalledWith('/content');
  });

  it('restores an archived post to drafts', async () => {
    repositories.content.getEditGuard.mockResolvedValueOnce(guard({ status: 'archived' }));

    expect(await updateContentStatus('c1', 'draft')).toEqual({ success: true });
    expect(repositories.content.setStatus).toHaveBeenCalledWith('c1', 'draft');
  });

  it.each(['review', 'approved', 'scheduled', 'published'])('refuses a move to %s, which only a gate makes', async (status) => {
    expect(await updateContentStatus('c1', status)).toEqual({
      error: 'Schedule or mark the post as posted to move it on.',
    });
    expect(repositories.content.setStatus).not.toHaveBeenCalled();
  });

  it('refuses to archive published content', async () => {
    repositories.content.getEditGuard.mockResolvedValueOnce(guard({ status: 'published' }));

    expect(await updateContentStatus('c1', 'archived')).toEqual({
      error: 'Published content cannot be archived.',
    });
  });

  it("refuses the other founder's post", async () => {
    userId = 'tm-2';
    repositories.content.getEditGuard.mockResolvedValueOnce(guard(ALEX));

    expect(await updateContentStatus('c1', 'archived')).toEqual({
      error: 'Only Alex can change this post.',
    });
    expect(repositories.content.setStatus).not.toHaveBeenCalled();
  });

  it('returns the auth error when signed out', async () => {
    authed = false;

    expect(await updateContentStatus('c1', 'archived')).toEqual({
      error: 'You need to be signed in to do that.',
    });
    expect(repositories.content.setStatus).not.toHaveBeenCalled();
  });
});

describe('createContent', () => {
  it('refuses to create an item already past the draft stage', async () => {
    const form = new FormData();
    form.set('title', 'A post');
    form.set('type', 'linkedin');
    form.set('status', 'scheduled');

    expect(await createContent(form)).toHaveProperty('error');
    expect(repositories.content.createItem).not.toHaveBeenCalled();
  });
});
