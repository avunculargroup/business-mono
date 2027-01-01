import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { GoldBlock } from './GoldBlock';

describe('GoldBlock', () => {
  it('is hidden from assistive technology, so a heading reads as its own words', () => {
    const { container } = render(<GoldBlock />);
    const block = container.querySelector('[data-gold-block]');
    expect(block).toHaveAttribute('aria-hidden', 'true');
  });

  it('draws all six faces of the block', () => {
    const { container } = render(<GoldBlock />);
    const cube = container.querySelector('[data-gold-block] > span');
    expect(cube?.children).toHaveLength(6);
  });

  it('sizes its edge from the box it is given', () => {
    const { container } = render(<GoldBlock size={40} />);
    const block = container.querySelector<HTMLElement>('[data-gold-block]');
    expect(block?.style.width).toBe('40px');
    expect(block?.style.getPropertyValue('--edge')).toBe('24px');
  });
});
