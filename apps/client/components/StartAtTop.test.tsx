import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render } from '@testing-library/react';

let pathname = '/';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));

import { StartAtTop, startAtTop } from './StartAtTop';

describe('StartAtTop', () => {
  let scrollTo: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    pathname = '/';
    window.history.replaceState(null, '', '/');
    scrollTo = vi.fn();
    vi.stubGlobal('scrollTo', scrollTo);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('scrolls to the top when a nav tap arrives at its page', () => {
    const { rerender } = render(<StartAtTop />);

    startAtTop('/prepare');
    expect(scrollTo).not.toHaveBeenCalled();

    pathname = '/prepare';
    rerender(<StartAtTop />);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it('leaves back and forward alone, so the old position comes back', () => {
    const { rerender } = render(<StartAtTop />);

    pathname = '/signals';
    rerender(<StartAtTop />);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('scrolls at once when the tap is on the page already open', () => {
    window.history.replaceState(null, '', '/prepare');
    pathname = '/prepare';
    render(<StartAtTop />);

    startAtTop('/prepare');
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it('forgets a tap that landed somewhere else, so a later back keeps its place', () => {
    const { rerender } = render(<StartAtTop />);

    startAtTop('/prepare');
    pathname = '/login';
    rerender(<StartAtTop />);
    expect(scrollTo).not.toHaveBeenCalled();

    pathname = '/prepare';
    rerender(<StartAtTop />);
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
