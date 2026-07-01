import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TabManager, TabLimitError } from '../src/components/TabManager';

// Mock useNavigate
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  return { ...actual, useNavigate: () => mockNavigate };
});

const mockTabs = [
  { roomId: 'room-1', subTopicName: 'בחירות 2024' },
  { roomId: 'room-2', subTopicName: 'AI ואתיקה' },
  { roomId: 'room-3', subTopicName: 'כלכלה ירוקה' },
];

describe('TabManager', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
  });

  it('should render all tabs', () => {
    render(
      <MemoryRouter>
        <TabManager tabs={mockTabs} />
      </MemoryRouter>
    );
    expect(screen.getByText('בחירות 2024')).toBeInTheDocument();
    expect(screen.getByText('AI ואתיקה')).toBeInTheDocument();
    expect(screen.getByText('כלכלה ירוקה')).toBeInTheDocument();
  });

  it('should highlight the active tab', () => {
    render(
      <MemoryRouter>
        <TabManager tabs={mockTabs} activeRoomId="room-2" />
      </MemoryRouter>
    );
    const activeTab = screen.getByText('AI ואתיקה').closest('button');
    expect(activeTab?.getAttribute('aria-selected')).toBe('true');
  });

  it('should navigate to room URL on tab click', () => {
    render(
      <MemoryRouter>
        <TabManager tabs={mockTabs} />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByText('בחירות 2024'));
    expect(mockNavigate).toHaveBeenCalledWith('/rooms/room-1');
  });

  it('should call onClose when close button is clicked', () => {
    const onClose = vi.fn();
    render(
      <MemoryRouter>
        <TabManager tabs={mockTabs} onClose={onClose} />
      </MemoryRouter>
    );
    const closeButtons = screen.getAllByRole('button', { name: /סגור/ });
    fireEvent.click(closeButtons[0]);
    expect(onClose).toHaveBeenCalledWith('room-1');
  });

  it('should show tab limit indicator when at max', () => {
    const fullTabs = Array.from({ length: 5 }, (_, i) => ({
      roomId: `room-${i}`,
      subTopicName: `נושא ${i}`,
    }));
    render(
      <MemoryRouter>
        <TabManager tabs={fullTabs} />
      </MemoryRouter>
    );
    expect(screen.getByText('5/5 חוצצים')).toBeInTheDocument();
  });

  it('should show empty state when no tabs', () => {
    render(
      <MemoryRouter>
        <TabManager tabs={[]} />
      </MemoryRouter>
    );
    expect(screen.getByText('אין חדרים פעילים')).toBeInTheDocument();
  });

  it('should cap displayed tabs at maxTabs', () => {
    const manyTabs = Array.from({ length: 7 }, (_, i) => ({
      roomId: `room-${i}`,
      subTopicName: `נושא ${i}`,
    }));
    render(
      <MemoryRouter>
        <TabManager tabs={manyTabs} maxTabs={5} />
      </MemoryRouter>
    );
    const tabButtons = screen.getAllByRole('tab');
    expect(tabButtons.length).toBe(5);
  });

  it('should have accessible tablist role', () => {
    render(
      <MemoryRouter>
        <TabManager tabs={mockTabs} />
      </MemoryRouter>
    );
    expect(screen.getByRole('tablist')).toBeInTheDocument();
  });
});

describe('TabLimitError', () => {
  it('should display error message with max tab count', () => {
    render(<TabLimitError maxTabs={5} />);
    expect(screen.getByText(/לא ניתן לפתוח יותר מ-5 חוצצים/)).toBeInTheDocument();
  });

  it('should have alert role for accessibility', () => {
    render(<TabLimitError />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});
