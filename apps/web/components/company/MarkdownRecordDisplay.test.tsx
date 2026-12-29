import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MarkdownRecordDisplay } from './MarkdownRecordDisplay';

describe('MarkdownRecordDisplay', () => {
  it('renders markdown without an editor', () => {
    const { container } = render(<MarkdownRecordDisplay content={'## Mission\n\nSome **bold** text'} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Mission' })).toBeInTheDocument();
    expect(screen.getByText('bold').tagName).toBe('STRONG');
    expect(container.querySelector('.ProseMirror')).toBeNull();
  });

  it('drops raw html', () => {
    const { container } = render(<MarkdownRecordDisplay content={'Hi <script>alert(1)</script>'} />);
    expect(container.querySelector('script')).toBeNull();
  });
});
