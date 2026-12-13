import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderInEdition } from '@/test/edition';

let pathname = '/';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));

import { TabBar } from './TabBar';

describe('TabBar', () => {
  it('has four tabs, each named by its visible label', () => {
    renderInEdition(<TabBar />);

    for (const name of ['The Brief', 'Reference', 'Prepare', 'Account']) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument();
    }
    expect(screen.getAllByRole('link')).toHaveLength(4);
  });

  it('hides its icons from assistive technology', () => {
    renderInEdition(<TabBar />);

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
    renderInEdition(<TabBar />);

    const current = document.querySelectorAll('[aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent(label);
  });
});

describe('TabBar by edition', () => {
  it.each(['corporate', 'smsf'] as const)('shows all four places in the %s edition', (edition) => {
    pathname = '/';
    renderInEdition(<TabBar />, edition);

    const nav = screen.getByRole('navigation', { name: 'Main' });
    const labels = Array.from(nav.querySelectorAll('a')).map((a) => a.textContent);
    expect(labels).toEqual(['The Brief', 'Reference', 'Prepare', 'Account']);
  });
});
