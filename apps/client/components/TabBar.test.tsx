import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

let pathname = '/';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));

import { TabBar } from './TabBar';

describe('TabBar', () => {
  it('has four tabs, each named by its visible label', () => {
    render(<TabBar />);

    for (const name of ['The Brief', 'Reference', 'Prepare', 'Account']) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument();
    }
    expect(screen.getAllByRole('link')).toHaveLength(4);
  });

  it('hides its icons from assistive technology', () => {
    render(<TabBar />);

    const icons = document.querySelectorAll('svg');
    expect(icons).toHaveLength(4);
    for (const icon of icons) expect(icon).toHaveAttribute('aria-hidden', 'true');
  });

  it.each([
    ['/', 'The Brief'],
    ['/register/x', 'Reference'],
    ['/directory/how-we-make-money', 'Reference'],
    ['/prepare/y', 'Prepare'],
    ['/account', 'Account'],
  ])('marks exactly one tab current on %s', (path, label) => {
    pathname = path;
    render(<TabBar />);

    const current = document.querySelectorAll('[aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent(label);
  });
});
