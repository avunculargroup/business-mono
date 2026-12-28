import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const loadFeatureImages = vi.fn();
const pickFeatureImage = vi.fn();
vi.mock('@/app/actions/newsletterFeatureImage', () => ({
  loadFeatureImages: (...a: unknown[]) => loadFeatureImages(...a),
  pickFeatureImage: (...a: unknown[]) => pickFeatureImage(...a),
}));
const success = vi.fn();
const error = vi.fn();
vi.mock('@platform/ui/ToastProvider', () => ({ useToast: () => ({ success, error }) }));

const { NewsletterFeatureImage } = await import('./NewsletterFeatureImage');

const options = [
  { image_url: 'https://cdn.theblock.co/a.jpg', story_id: 's1', story_title: 'Strategy buys more bitcoin', source_title: 'a', source_url: 'https://theblock.co/a', source_name: 'The Block' },
  { image_url: 'https://bitcoinmagazine.com/c.jpg', story_id: 's2', story_title: 'Treasury firms', source_title: 'c', source_url: 'https://bitcoinmagazine.com/c', source_name: 'Bitcoin Magazine' },
];

beforeEach(() => {
  loadFeatureImages.mockReset();
  pickFeatureImage.mockReset();
  success.mockReset();
  error.mockReset();
});

describe('NewsletterFeatureImage', () => {
  it("shows the issue's pictures and picks one on a press", async () => {
    loadFeatureImages.mockResolvedValue({ success: true, gallery: { options, picked: null, locked: null } });
    pickFeatureImage.mockResolvedValue({
      success: true,
      picked: { url: 'https://store.example/run/x.jpg', original_url: options[1]!.image_url, credit: 'Bitcoin Magazine', credit_url: options[1]!.source_url, story_title: 'Treasury firms' },
    });
    render(<NewsletterFeatureImage workflowRunId="run-1" note="Update the draft to take it." />);

    const tile = await screen.findByRole('button', { name: /Bitcoin Magazine: Treasury firms/ });
    expect(screen.getByRole('button', { name: 'No picture' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Update the draft to take it.')).toBeInTheDocument();
    fireEvent.click(tile);

    await waitFor(() => expect(pickFeatureImage).toHaveBeenCalledWith('run-1', 'https://bitcoinmagazine.com/c.jpg'));
    expect(await screen.findByText(/Picture: Bitcoin Magazine/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Bitcoin Magazine: Treasury firms/ })).toHaveAttribute('aria-pressed', 'true');
    expect(success).toHaveBeenCalledWith('Picture picked.');
  });

  it('says so when no story came with a picture', async () => {
    loadFeatureImages.mockResolvedValue({ success: true, gallery: { options: [], picked: null, locked: null } });
    render(<NewsletterFeatureImage workflowRunId="run-1" />);
    expect(await screen.findByText(/came with a picture/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the picture but no gallery once the issue is scheduled', async () => {
    loadFeatureImages.mockResolvedValue({
      success: true,
      gallery: {
        options,
        picked: { url: 'https://store.example/run/x.jpg', original_url: options[0]!.image_url, credit: 'The Block', credit_url: null, story_title: 'Strategy buys more bitcoin' },
        locked: 'This issue is scheduled. Cancel the schedule to change its picture.',
      },
    });
    render(<NewsletterFeatureImage workflowRunId="run-1" />);
    expect(await screen.findByText(/This issue is scheduled/)).toBeInTheDocument();
    expect(screen.getByText(/Picture: The Block/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it("shows the server's word when a pick fails", async () => {
    loadFeatureImages.mockResolvedValue({ success: true, gallery: { options, picked: null, locked: null } });
    pickFeatureImage.mockResolvedValue({ error: 'That picture is over 5 MB. Try another.' });
    render(<NewsletterFeatureImage workflowRunId="run-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /The Block: Strategy/ }));
    await waitFor(() => expect(error).toHaveBeenCalledWith('That picture is over 5 MB. Try another.'));
  });
});
