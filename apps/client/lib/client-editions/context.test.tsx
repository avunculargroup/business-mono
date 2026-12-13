import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ClientEditionProvider, useClientEdition } from './context';
import { CLIENT_EDITIONS } from './index';

function Name() {
  return <p>{useClientEdition().name}</p>;
}

describe('useClientEdition', () => {
  it('reads the edition from the provider', () => {
    render(
      <ClientEditionProvider edition={CLIENT_EDITIONS.smsf}>
        <Name />
      </ClientEditionProvider>,
    );
    expect(screen.getByText('SMSF')).toBeInTheDocument();
  });

  it('throws outside the provider', () => {
    // React logs the error it rethrows; keep the test output clean.
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Name />)).toThrow('outside ClientEditionProvider');
    spy.mockRestore();
  });
});
