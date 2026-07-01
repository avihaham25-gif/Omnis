import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ReputationBar } from '../src/components/Reputation/ReputationBar';
import { ReputationModal } from '../src/components/Reputation/ReputationModal';
import type { ReputationStar } from '@omnis/shared';

// Mock reputation store
vi.mock('../src/stores/reputation-store', () => ({
  useReputationStore: vi.fn((selector) => {
    const state = {
      profile: {
        stars: [
          { domain: 'גיאופוליטיקה', color: '#e53e3e', intensity: 0.6, score: 60 },
          { domain: 'רפואה', color: '#3182ce', intensity: 0.3, score: 30 },
          { domain: 'כלכלה', color: '#38a169', intensity: 0.8, score: 80 },
          { domain: 'טכנולוגיה', color: '#805ad5', intensity: 0.1, score: 10 },
          { domain: 'חברה', color: '#dd6b20', intensity: 0.5, score: 50 },
        ],
        overallScore: 46,
      },
      breakdown: {
        timeSpent: 120,
        likesReceived: 8,
        votesReceived: 5,
        approvedPromptInitiatives: 2,
        bySubTopic: new Map(),
      },
      selectedDomain: null,
    };
    return selector ? selector(state) : state;
  }),
}));

describe('ReputationBar', () => {
  it('should render 5 stars', () => {
    const { container } = render(<ReputationBar />);
    const stars = container.querySelectorAll('.rounded-full');
    expect(stars.length).toBe(5);
  });

  it('should set star opacity based on intensity', () => {
    const mockStars: ReputationStar[] = [
      { domain: 'test', color: '#ff0000', intensity: 0.6, score: 60 },
      { domain: 'test2', color: '#00ff00', intensity: 0.2, score: 20 },
      { domain: 'test3', color: '#0000ff', intensity: 0, score: 0 },
      { domain: 'test4', color: '#ff00ff', intensity: 1, score: 100 },
      { domain: 'test5', color: '#ffff00', intensity: 0.5, score: 50 },
    ];
    const { container } = render(<ReputationBar stars={mockStars} clickable={false} />);
    const firstStar = container.querySelector('.rounded-full') as HTMLElement;
    // intensity 0.6 → opacity = 0.3 + 0.6 * 0.7 = 0.72
    expect(firstStar.style.opacity).toBe(String(0.3 + 0.6 * 0.7));
  });

  it('should open modal when clicked', () => {
    render(<ReputationBar />);
    fireEvent.click(screen.getByLabelText('סרגל מוניטין — לחץ לפירוט'));
    expect(screen.getByText('פירוט מוניטין')).toBeInTheDocument();
  });

  it('should NOT open modal when clickable=false', () => {
    render(<ReputationBar clickable={false} />);
    fireEvent.click(screen.getByLabelText('סרגל מוניטין — לחץ לפירוט'));
    expect(screen.queryByText('פירוט מוניטין')).not.toBeInTheDocument();
  });

  it('should be accessible with aria-labels', () => {
    render(<ReputationBar />);
    expect(screen.getByLabelText('סרגל מוניטין — לחץ לפירוט')).toBeInTheDocument();
  });

  it('should apply brightness filter for high-intensity stars', () => {
    const highIntensityStars: ReputationStar[] = [
      { domain: 'test', color: '#ff0000', intensity: 0.9, score: 90 },
      { domain: 'test2', color: '#00ff00', intensity: 0.2, score: 20 },
      { domain: 'test3', color: '#0000ff', intensity: 0.5, score: 50 },
      { domain: 'test4', color: '#ff00ff', intensity: 0.3, score: 30 },
      { domain: 'test5', color: '#ffff00', intensity: 0.4, score: 40 },
    ];
    const { container } = render(<ReputationBar stars={highIntensityStars} clickable={false} />);
    const firstStar = container.querySelector('.rounded-full') as HTMLElement;
    // intensity 0.9 > 0.7, so filter should include brightness
    expect(firstStar.style.filter).toContain('brightness');
  });

  it('should have reputation-star-glow class for animation support', () => {
    const { container } = render(<ReputationBar />);
    const stars = container.querySelectorAll('.reputation-star-glow');
    expect(stars.length).toBe(5);
  });
});

describe('ReputationModal', () => {
  it('should show breakdown stats', () => {
    render(<ReputationModal onClose={vi.fn()} />);
    expect(screen.getByText('120 דקות')).toBeInTheDocument();
    expect(screen.getByText('8')).toBeInTheDocument(); // likes
    expect(screen.getByText('5')).toBeInTheDocument(); // votes
    expect(screen.getByText('2')).toBeInTheDocument(); // prompts
  });

  it('should show domain names and scores', () => {
    render(<ReputationModal onClose={vi.fn()} />);
    expect(screen.getByText('גיאופוליטיקה')).toBeInTheDocument();
    expect(screen.getByText('רפואה')).toBeInTheDocument();
  });

  it('should call onClose when close button clicked', () => {
    const onClose = vi.fn();
    render(<ReputationModal onClose={onClose} />);
    fireEvent.click(screen.getByLabelText('סגור'));
    expect(onClose).toHaveBeenCalled();
  });

  it('should call onClose when clicking backdrop', () => {
    const onClose = vi.fn();
    const { container } = render(<ReputationModal onClose={onClose} />);
    const backdrop = container.querySelector('.fixed.inset-0') as HTMLElement;
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalled();
  });

  it('should NOT propagate click from modal content to backdrop', () => {
    const onClose = vi.fn();
    render(<ReputationModal onClose={onClose} />);
    const card = screen.getByText('פירוט מוניטין').closest('.card') as HTMLElement;
    fireEvent.click(card);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('should NOT show any session tokens or internal data', () => {
    const { container } = render(<ReputationModal onClose={vi.fn()} />);
    const html = container.innerHTML;
    expect(html).not.toContain('token');
    expect(html).not.toContain('session');
    expect(html).not.toContain('hash');
    expect(html).not.toContain('weight');
  });
});
