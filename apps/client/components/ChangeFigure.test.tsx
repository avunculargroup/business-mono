import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ChangeFigure } from './ChangeFigure';

describe('ChangeFigure', () => {
  it('states the signed figure, its unit and what it is measured from', () => {
    render(
      <ChangeFigure
        change={{ value: '+1,222', unit: 'AUD', since: '2026-12-10', basis: 'derived' }}
        absent="—"
      />,
    );

    expect(document.body).toHaveTextContent('+1,222 AUD since 10 Dec');
  });

  it('carries no arrow and no direction class, whichever way it moved', () => {
    const { container } = render(
      <ChangeFigure
        change={{ value: '-0.25', unit: 'pp', since: '2026-07-01', basis: 'derived' }}
        absent="—"
      />,
    );

    expect(container.textContent).not.toMatch(/[▲▼↑↓→←]/);
    expect(container.innerHTML).not.toMatch(/up|down|positive|negative|gain|loss/i);
  });

  it('renders the caller’s absence wording when there is no change', () => {
    render(<ChangeFigure change={null} absent="No previous observation held" />);

    expect(screen.getByText('No previous observation held')).toBeInTheDocument();
  });
});
