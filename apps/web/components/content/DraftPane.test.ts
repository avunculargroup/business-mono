import { describe, expect, it, vi } from 'vitest';

// DraftPane itself is an async server component; only its pure helper is
// tested here. The page tests cover what it is handed.
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));

import { editorVariants } from './DraftPane';
import { fakeContentDetail } from '@/test/mocks/repositories';

describe('editorVariants', () => {
  it('lists the draft and its siblings in inbox order, each linking by slug', () => {
    const item = fakeContentDetail({
      slug: 'chris-x',
      type: 'twitter_x',
      accountName: 'Chris (X)',
      platform: 'twitter_x',
      siblings: [
        { id: 'a', slug: 'chris-li', type: 'linkedin', accountName: 'Chris (LinkedIn)', platform: 'linkedin' },
        { id: 'b', slug: 'carri-li', type: 'linkedin', accountName: 'Carri (LinkedIn)', platform: 'linkedin' },
      ],
    });

    expect(editorVariants(item, (slug) => `/content?item=${slug}`)).toEqual([
      { slug: 'carri-li', label: 'Carri · LinkedIn', href: '/content?item=carri-li' },
      { slug: 'chris-li', label: 'Chris · LinkedIn', href: '/content?item=chris-li' },
      { slug: 'chris-x', label: 'Chris · X', href: '/content?item=chris-x' },
    ]);
  });

  it('is empty for a draft with no siblings, so no tabs show', () => {
    expect(editorVariants(fakeContentDetail({ siblings: [] }), (s) => s)).toEqual([]);
  });
});
