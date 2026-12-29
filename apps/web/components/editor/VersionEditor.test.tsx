import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { VersionEditor, type EditableVersion } from './VersionEditor';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@platform/ui/ToastProvider', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));

const versions: EditableVersion[] = [
  { id: 'v1', version_number: 1, status: 'approved', content: { markdown: 'First' } },
  { id: 'v2', version_number: 2, status: 'draft', content: { markdown: 'Second' } },
];

function renderEditor(overrides: Partial<Parameters<typeof VersionEditor>[0]> = {}) {
  const props = {
    versions,
    toMarkdown: (v: EditableVersion) => (v.content as { markdown: string }).markdown,
    statusLabels: { draft: 'Draft', approved: 'Approved' },
    backHref: '/docs',
    backLabel: 'Docs',
    saveVersion: vi.fn().mockResolvedValue({}),
    createVersion: vi.fn().mockResolvedValue({ version_number: 3 }),
    approveVersion: vi.fn().mockResolvedValue({}),
    ...overrides,
  };
  render(<VersionEditor {...props} />);
  return props;
}

describe('VersionEditor', () => {
  it('opens on the latest version with its label and back link', () => {
    renderEditor();
    expect(screen.getByRole('combobox', { name: 'Select version' })).toHaveValue('v2');
    expect(screen.getByText('Draft')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Docs/ })).toHaveAttribute('href', '/docs');
  });

  it('approves the selected draft through the passed action', async () => {
    const props = renderEditor();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(props.approveVersion).toHaveBeenCalledWith('v2'));
  });

  it('forks an approved version into a new draft', async () => {
    const props = renderEditor();
    fireEvent.change(screen.getByRole('combobox', { name: 'Select version' }), { target: { value: 'v1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save as new draft' }));
    await waitFor(() => expect(props.createVersion).toHaveBeenCalledTimes(1));
    const fd = props.createVersion.mock.calls[0][0] as FormData;
    expect(JSON.parse(fd.get('content') as string)).toEqual({ markdown: 'First' });
  });
});
