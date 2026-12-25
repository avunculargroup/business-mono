import { describe, expect, it } from 'vitest';
import { eligibilityOf, isBadTitle, type HeadlineCandidate } from './eligibility.js';

const base: HeadlineCandidate = {
  id: 'n1',
  title: 'Regulator publishes guidance on digital asset platforms',
  url: 'https://example.com/story',
  canonical_url: null,
  category: 'regulatory',
  status: 'new',
  publisher_status: 'approved',
};

describe('eligibilityOf', () => {
  it('passes a clean article from an approved publisher', () => {
    expect(eligibilityOf(base)).toBe('eligible');
  });

  it('drops an email issue with no web copy', () => {
    expect(eligibilityOf({ ...base, url: 'email://the-block/abc' })).toBe('email_issue');
  });

  it('drops a link that is still a newsletter tracking wrapper', () => {
    expect(eligibilityOf({ ...base, url: 'https://email-st.seekingalpha.com/abc' })).toBe('unresolved_link');
  });

  it('uses the resolved canonical link when one is set', () => {
    expect(
      eligibilityOf({ ...base, url: 'https://email-st.seekingalpha.com/abc', canonical_url: 'https://example.com/x' }),
    ).toBe('eligible');
  });

  it('drops bare-hash and very short titles', () => {
    expect(eligibilityOf({ ...base, title: 'ad9c4f8d' })).toBe('bad_title');
    expect(eligibilityOf({ ...base, title: 'Undercut' })).toBe('bad_title');
  });

  it('drops unvetted and ignored publishers, unvetted first', () => {
    expect(eligibilityOf({ ...base, publisher_status: null })).toBe('unvetted_publisher');
    expect(eligibilityOf({ ...base, publisher_status: 'ignored' })).toBe('ignored_publisher');
  });

  it('drops archived and uncategorised items', () => {
    expect(eligibilityOf({ ...base, status: 'archived' })).toBe('archived');
    expect(eligibilityOf({ ...base, category: 'podcast' })).toBe('no_category');
  });

  it('gives the first reason that applies', () => {
    expect(eligibilityOf({ ...base, title: 'x', publisher_status: null, status: 'archived' })).toBe('bad_title');
    // A story that would reach a founder for vetting must otherwise be usable.
    expect(eligibilityOf({ ...base, publisher_status: null, status: 'archived' })).toBe('archived');
    expect(eligibilityOf({ ...base, publisher_status: null, category: null })).toBe('no_category');
  });

  it('treats a platform story as one to vet', () => {
    expect(eligibilityOf({ ...base, publisher_status: 'platform' })).toBe('unvetted_publisher');
  });
});

describe('isBadTitle', () => {
  it('keeps an ordinary headline', () => {
    expect(isBadTitle('Central bank holds the cash rate')).toBe(false);
  });
});

describe('email issues', () => {
  it('drops an issue even when it has a hosted web copy', () => {
    expect(
      eligibilityOf({ ...base, url: 'email://onramp/abc', canonical_url: 'https://onramp.example/issue-12' }),
    ).toBe('email_issue');
  });
});
