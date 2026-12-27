import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { GlossaryChips } from './GlossaryChips';

describe('GlossaryChips', () => {
  it('links each term to its entry under one label', () => {
    render(
      <GlossaryChips
        label="findings"
        chips={[
          { slug: 'mayer-multiple', term: 'Mayer Multiple' },
          { slug: '200-day-moving-average', term: '200-day moving average' },
        ]}
      />,
    );

    expect(screen.getByRole('list', { name: 'In the glossary' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mayer Multiple' })).toHaveAttribute(
      'href',
      '/glossary/mayer-multiple',
    );
    expect(screen.getAllByRole('link')).toHaveLength(2);
  });

  it('adds a row for the law and rulings the section names, under the same hairline', () => {
    render(
      <GlossaryChips
        label="news"
        chips={[]}
        law={[{ slug: 'sample-high-court', title: 'Regulator v Sample Lender' }]}
      />,
    );

    expect(screen.queryByRole('list', { name: 'In the glossary' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Regulator v Sample Lender' })).toHaveAttribute(
      'href',
      '/law/sample-high-court',
    );
  });

  it('renders nothing when the section uses no term', () => {
    const { container } = render(<GlossaryChips label="news" chips={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
