import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

let pathname = '/';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));

import { Nav } from './Nav';

function currentLabels(): string[] {
  return Array.from(document.querySelectorAll('[aria-current="page"]')).map(
    (el) => el.textContent ?? '',
  );
}

describe('Nav', () => {
  it('offers the three places and Account, not the eight routes', () => {
    render(<Nav />);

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
    render(<Nav />);

    expect(currentLabels()).toEqual([label]);
  });

  it('marks nothing current on a path in no place', () => {
    pathname = '/registers';
    render(<Nav />);

    expect(currentLabels()).toEqual([]);
  });
});
