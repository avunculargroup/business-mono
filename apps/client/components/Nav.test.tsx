import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderInEdition } from '@/test/edition';

let pathname = '/';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));

import { Nav } from './Nav';

function currentLabels(): string[] {
  return Array.from(document.querySelectorAll('[aria-current="page"]')).map(
    (el) => el.textContent ?? '',
  );
}

describe('Nav', () => {
  it('shows the BTS mark beside the lockup, hidden from assistive technology', () => {
    renderInEdition(<Nav />);

    const home = screen.getByRole('link', { name: 'Minute, by Bitcoin Treasury Solutions' });
    const mark = home.querySelector('img');
    expect(mark).toHaveAttribute('src', '/bts-logo.svg');
    expect(mark).toHaveAttribute('alt', '');
  });

  it('offers the three places and Account, not the eight routes', () => {
    renderInEdition(<Nav />);

    const nav = screen.getByRole('navigation', { name: 'Main' });
    const labels = Array.from(nav.querySelectorAll('a')).map((a) => a.textContent);
    expect(labels).toEqual(['The Brief', 'Reference', 'Prepare', 'Account']);
  });

  it.each([
    ['/', 'The Brief'],
    ['/register/x', 'Reference'],
    ['/prepare/y', 'Prepare'],
    ['/account', 'Account'],
  ])('marks exactly one item current on %s', (path, label) => {
    pathname = path;
    renderInEdition(<Nav />);

    expect(currentLabels()).toEqual([label]);
  });

  it('marks nothing current on a path in no place', () => {
    pathname = '/registers';
    renderInEdition(<Nav />);

    expect(currentLabels()).toEqual([]);
  });
});

describe('Nav by edition', () => {
  it.each(['corporate', 'smsf'] as const)('shows all four places in the %s edition', (edition) => {
    pathname = '/';
    renderInEdition(<Nav />, edition);

    const nav = screen.getByRole('navigation', { name: 'Main' });
    const labels = Array.from(nav.querySelectorAll('a')).map((a) => a.textContent);
    expect(labels).toEqual(['The Brief', 'Reference', 'Prepare', 'Account']);
  });
});
