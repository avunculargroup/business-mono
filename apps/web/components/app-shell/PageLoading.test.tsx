import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';

import { PageLoading } from './PageLoading';

describe('PageLoading', () => {
  it('keeps the real header and title above the placeholder', () => {
    render(<PageLoading title="Contacts" variant="table" />);

    expect(screen.getByRole('heading', { level: 1, name: 'Contacts' })).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Loading' })).toHaveAttribute('data-variant', 'table');
    // The header is real, so the skeleton draws no title bar of its own.
    expect(screen.queryByTestId('skeleton-toolbar')).not.toBeInTheDocument();
  });

  it('shows a grey title and the back link for a page titled by its record', () => {
    render(<PageLoading backHref="/crm/companies" variant="detail" />);

    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    expect(screen.getByTestId('loading-title')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/crm/companies');
    expect(screen.queryByTestId('skeleton-header')).not.toBeInTheDocument();
  });
});
