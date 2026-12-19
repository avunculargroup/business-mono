import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PageLoading } from './PageLoading';

describe('PageLoading', () => {
  it.each(['edition', 'page'] as const)('announces itself as loading in the %s shape', (variant) => {
    const { container } = render(<PageLoading variant={variant} />);

    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-busy', 'true');
    expect(status).toHaveAttribute('data-variant', variant);
    // The only words are the hidden "Loading": nothing in a placeholder
    // should read as content.
    expect(container.textContent).toBe('Loading');
  });
});
