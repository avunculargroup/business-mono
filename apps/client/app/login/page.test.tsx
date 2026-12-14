import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

// The form is a client component wired to a server action; the page test is
// about the header, so stub it.
vi.mock('./LoginForm', () => ({ LoginForm: () => null }));

import LoginPage from './page';

describe('LoginPage', () => {
  it('shows the BTS mark above the lockup, hidden from assistive technology', () => {
    const { container } = render(<LoginPage />);

    const header = container.querySelector('header');
    const mark = header?.querySelector('img');
    expect(mark).toHaveAttribute('src', '/bts-logo.svg');
    expect(mark).toHaveAttribute('alt', '');
    expect(header?.firstElementChild).toBe(mark);
    expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
  });
});
