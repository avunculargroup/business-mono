import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const approve = vi.fn();
const mapHost = vi.fn();
const ignore = vi.fn();
vi.mock('@/app/actions/briefHeadlines', () => ({
  approvePublisherHost: (...a: unknown[]) => approve(...a),
  mapHostToPublisher: (...a: unknown[]) => mapHost(...a),
  ignorePublisherHost: (...a: unknown[]) => ignore(...a),
}));
const errorToast = vi.fn();
vi.mock('@platform/ui/ToastProvider', () => ({ useToast: () => ({ success: vi.fn(), error: errorToast }) }));

const { PublisherVetting } = await import('./PublisherVetting');

const queue = [{ host: 'coindesk.com', items30d: 12, strong30d: 4, briefDrops: 3 }];
const publishers = [{ id: 'p1', name: 'Investing.com', status: 'approved' as const, hosts: ['investing.com'] }];

beforeEach(() => {
  approve.mockReset();
  mapHost.mockReset();
  ignore.mockReset();
  errorToast.mockReset();
});

describe('PublisherVetting', () => {
  it('lists sites to vet with how often they appeared', () => {
    render(<PublisherVetting initialQueue={queue} initialPublishers={publishers} />);
    expect(screen.getByText('coindesk.com')).toBeInTheDocument();
    expect(screen.getByText(/12 stories this month, 4 strong, kept out of the Brief 3 times/)).toBeInTheDocument();
  });

  it('approves with a suggested name and takes the site off the list', async () => {
    approve.mockResolvedValue({ success: true, attributed: 12 });
    render(<PublisherVetting initialQueue={queue} initialPublishers={publishers} />);

    await userEvent.click(screen.getByRole('button', { name: 'Vet' }));
    expect(screen.getByLabelText('Publisher name')).toHaveValue('Coindesk');
    await userEvent.clear(screen.getByLabelText('Publisher name'));
    await userEvent.type(screen.getByLabelText('Publisher name'), 'CoinDesk');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(approve).toHaveBeenCalledWith('coindesk.com', 'CoinDesk', 'internal_only');
    expect(screen.getByText('To vet (0)')).toBeInTheDocument();
  });

  it('maps a site onto an approved publisher', async () => {
    mapHost.mockResolvedValue({ success: true, attributed: 2 });
    render(<PublisherVetting initialQueue={queue} initialPublishers={publishers} />);

    await userEvent.click(screen.getByRole('button', { name: 'Vet' }));
    await userEvent.click(screen.getByLabelText('Same as a publisher already approved'));
    await userEvent.selectOptions(screen.getByLabelText('Publisher'), 'p1');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(mapHost).toHaveBeenCalledWith('coindesk.com', 'p1');
  });

  it('keeps the site on the list and shows why when the save fails', async () => {
    approve.mockResolvedValue({ error: 'coindesk.com already belongs to CoinDesk. Map it to that publisher instead.' });
    render(<PublisherVetting initialQueue={queue} initialPublishers={publishers} />);

    await userEvent.click(screen.getByRole('button', { name: 'Vet' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(errorToast).toHaveBeenCalledWith('coindesk.com already belongs to CoinDesk. Map it to that publisher instead.');
    expect(screen.getByText('To vet (1)')).toBeInTheDocument();
  });
});
