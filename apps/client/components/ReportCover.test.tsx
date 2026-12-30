import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { ReportCover } from './ReportCover';

const report = { title: 'Statement on Monetary Policy', publisherName: 'RBA' };

describe('ReportCover', () => {
  it('shows the picture of page one when there is one, hidden from screen readers', () => {
    const { container } = render(
      <ReportCover report={{ ...report, coverUrl: 'https://signed.invalid/cover.webp', coverKind: 'page' }} />,
    );

    const image = container.querySelector('img');
    expect(image).toHaveAttribute('src', 'https://signed.invalid/cover.webp');
    expect(image).toHaveAttribute('alt', '');
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    expect(container).not.toHaveTextContent('Statement on Monetary Policy');
  });

  it('draws a cover from the title and publisher when there is no picture', () => {
    const { container } = render(<ReportCover report={{ ...report, coverUrl: null, coverKind: null }} />);

    expect(container.querySelector('img')).toBeNull();
    expect(container).toHaveTextContent('RBA');
    expect(container).toHaveTextContent('Statement on Monetary Policy');
  });

  it('sets a share image across the top of the drawn cover, with the title under it', () => {
    const { container } = render(
      <ReportCover report={{ ...report, coverUrl: 'https://signed.invalid/share.webp', coverKind: 'share' }} />,
    );

    expect(container.querySelector('img')).toHaveAttribute('src', 'https://signed.invalid/share.webp');
    expect(container).toHaveTextContent('RBA');
    expect(container).toHaveTextContent('Statement on Monetary Policy');
  });
});
