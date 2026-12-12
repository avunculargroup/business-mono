import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

let pathname = '/';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));

import { ReferenceNav } from './ReferenceNav';

describe('ReferenceNav', () => {
  it.each(['/', '/prepare', '/prepare/y', '/account', '/registers'])(
    'renders nothing outside Reference (%s)',
    (path) => {
      pathname = path;
      const { container } = render(<ReferenceNav />);

      expect(container).toBeEmptyDOMElement();
    },
  );

  it('lists All reference, then the sections in order', () => {
    pathname = '/reference';
    render(<ReferenceNav />);

    const nav = screen.getByRole('navigation', { name: 'Reference sections' });
    const labels = Array.from(nav.querySelectorAll('a')).map((a) => a.textContent);
    expect(labels).toEqual([
      'All reference',
      'Editions',
      'Indicators',
      'Signals',
      'Register',
      'Library',
      'Directory',
    ]);
  });

  it('marks the hub current only on the hub, with no back link there', () => {
    pathname = '/reference';
    render(<ReferenceNav />);

    const current = document.querySelectorAll('[aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent('All reference');
    expect(screen.queryByRole('link', { name: 'Reference' })).not.toBeInTheDocument();
  });

  it('marks a section current on its sub-paths and offers a way back to the hub', () => {
    pathname = '/register/locate-technologies';
    render(<ReferenceNav />);

    const current = document.querySelectorAll('[aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent('Register');
    expect(screen.getByRole('link', { name: 'Reference' })).toHaveAttribute('href', '/reference');
  });
});
