import { Component, type ReactNode } from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const push = vi.fn();
const acknowledgeDisclosure = vi.fn();

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/app/actions/disclosure', () => ({
  acknowledgeDisclosure: (formData: FormData) => acknowledgeDisclosure(formData),
}));

import { AcknowledgeForm } from './AcknowledgeForm';

// A failed action is rethrown into the nearest error boundary, as it was before
// the navigation moved to the client; this stands in for the app's.
class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <p>failed</p> : this.props.children;
  }
}

describe('AcknowledgeForm', () => {
  beforeEach(() => {
    push.mockReset();
    acknowledgeDisclosure.mockReset();
  });

  it('records the document and version, then opens the Brief by client navigation', async () => {
    acknowledgeDisclosure.mockResolvedValue(undefined);
    render(<AcknowledgeForm documentId="doc-1" documentVersion="1.2" />);

    fireEvent.click(screen.getByRole('button', { name: 'I have read the Service Statement' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/'));
    const formData = acknowledgeDisclosure.mock.calls[0]![0] as FormData;
    expect(formData.get('documentId')).toBe('doc-1');
    expect(formData.get('documentVersion')).toBe('1.2');
  });

  it('does not open the Brief when the acknowledgement fails', async () => {
    acknowledgeDisclosure.mockRejectedValue(new Error('write failed'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <Boundary>
        <AcknowledgeForm documentId="doc-1" documentVersion="1.2" />
      </Boundary>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'I have read the Service Statement' }));

    await screen.findByText('failed');
    expect(push).not.toHaveBeenCalled();
  });
});
