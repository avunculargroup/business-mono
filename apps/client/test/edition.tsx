import { render, type RenderResult } from '@testing-library/react';
import type { ClientType } from '@platform/data';
import { CLIENT_EDITIONS } from '@/lib/client-editions';
import { ClientEditionProvider } from '@/lib/client-editions/context';

/** Renders a client component inside the shell's edition provider. */
export function renderInEdition(ui: React.ReactElement, edition: ClientType = 'corporate'): RenderResult {
  return render(
    <ClientEditionProvider edition={CLIENT_EDITIONS[edition]}>{ui}</ClientEditionProvider>,
  );
}
