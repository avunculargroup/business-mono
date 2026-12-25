import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';

let pending = false;
vi.mock('next/link', () => ({ useLinkStatus: () => ({ pending }) }));

import { LinkPending } from './LinkPending';

describe('LinkPending', () => {
  it('renders nothing while the link is idle', () => {
    pending = false;
    const { container } = render(<LinkPending />);
    expect(container.innerHTML).toBe('');
  });

  it('leaves a hidden marker while the link is pending, with no text', () => {
    pending = true;
    const { container } = render(<LinkPending />);
    const marker = container.querySelector('[data-link-pending]');
    expect(marker).not.toBeNull();
    expect(marker).toHaveAttribute('hidden');
    expect(container.textContent).toBe('');
  });
});
