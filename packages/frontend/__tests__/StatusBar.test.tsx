import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StatusBar } from '../src/components/StatusBar';
import type { NumericAlias, ReputationStar } from '@omnis/shared';

const mockStars: ReputationStar[] = [
  { domain: 'גיאופוליטיקה', color: '#e53e3e', intensity: 0.6, score: 60 },
  { domain: 'רפואה', color: '#3182ce', intensity: 0.3, score: 30 },
  { domain: 'כלכלה', color: '#38a169', intensity: 0.8, score: 80 },
  { domain: 'טכנולוגיה', color: '#805ad5', intensity: 0.1, score: 10 },
  { domain: 'חברה', color: '#dd6b20', intensity: 0.5, score: 50 },
];

const mockParticipants = [
  { alias: 1 as NumericAlias, stars: mockStars },
  { alias: 3 as NumericAlias, stars: mockStars },
  { alias: 4 as NumericAlias, stars: mockStars },
];

describe('StatusBar', () => {
  it('should render participant aliases', () => {
    render(<StatusBar participants={mockParticipants} />);
    expect(screen.getByText('#1')).toBeInTheDocument();
    expect(screen.getByText('#3')).toBeInTheDocument();
    expect(screen.getByText('#4')).toBeInTheDocument();
  });

  it('should render 5 reputation stars per participant', () => {
    const { container } = render(<StatusBar participants={[mockParticipants[0]]} />);
    // 1 participant with 5 stars + 4 empty slots with 5 stars each = 25 total
    const stars = container.querySelectorAll('.reputation-star');
    expect(stars.length).toBe(25);
  });

  it('should highlight the current user', () => {
    const { container } = render(
      <StatusBar participants={mockParticipants} currentAlias={3 as NumericAlias} />,
    );
    // Find the element with alias #3 — its parent slot div should have ring styling
    const aliasText = screen.getByText('#3');
    const slotDiv = aliasText.parentElement;
    expect(slotDiv?.className).toContain('ring');
  });

  it('should show empty slots for remaining capacity', () => {
    const { container } = render(<StatusBar participants={mockParticipants} />);
    // 3 participants, so 2 empty slots
    const emptySlots = container.querySelectorAll('.opacity-20');
    expect(emptySlots.length).toBe(2);
  });

  it('should set star opacity based on intensity', () => {
    const { container } = render(<StatusBar participants={[mockParticipants[0]]} />);
    const firstStar = container.querySelector('.reputation-star[style]') as HTMLElement;
    // First star has intensity 0.6, so opacity should be 0.3 + 0.6*0.7 = 0.72
    expect(firstStar.style.opacity).toBe(String(0.3 + 0.6 * 0.7));
  });

  it('should set star background color from domain color', () => {
    const { container } = render(<StatusBar participants={[mockParticipants[0]]} />);
    const firstStar = container.querySelector('.reputation-star[style]') as HTMLElement;
    expect(firstStar.style.backgroundColor).toBe('rgb(229, 62, 62)'); // #e53e3e
  });

  it('should NOT display any session tokens or identifying info', () => {
    const { container } = render(
      <StatusBar participants={mockParticipants} currentAlias={1 as NumericAlias} />,
    );
    const html = container.innerHTML;
    expect(html).not.toContain('token');
    expect(html).not.toContain('session');
  });

  it('should cap participants at 5 maximum', () => {
    const fiveParticipants = [
      { alias: 1 as NumericAlias, stars: mockStars },
      { alias: 2 as NumericAlias, stars: mockStars },
      { alias: 3 as NumericAlias, stars: mockStars },
      { alias: 4 as NumericAlias, stars: mockStars },
      { alias: 5 as NumericAlias, stars: mockStars },
    ];
    const { container } = render(<StatusBar participants={fiveParticipants} />);
    // No empty slots when full
    const emptySlots = container.querySelectorAll('.opacity-20');
    expect(emptySlots.length).toBe(0);
    // 5 participants × 5 stars each = 25 stars
    const stars = container.querySelectorAll('.reputation-star');
    expect(stars.length).toBe(25);
  });

  it('should have proper accessibility labels', () => {
    render(<StatusBar participants={mockParticipants} />);
    expect(screen.getByRole('status')).toHaveAttribute('aria-label', 'משתתפי החדר');
    expect(screen.getByLabelText('מוניטין משתתף 1')).toBeInTheDocument();
  });
});
