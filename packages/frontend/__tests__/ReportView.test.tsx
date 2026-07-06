import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ReportView, type AnalyticalReport } from '../src/components/Knowledge/ReportView';

const ROOM_ID = 'a1b2c3d4-e5f6-4789-a012-3456789abcde';
const BASELINE_ID = `${ROOM_ID}.json`;

vi.mock('../src/services/api', () => ({
  api: {
    getRoomState: vi.fn(),
  },
}));

import { api } from '../src/services/api';

const mockReport: AnalyticalReport = {
  id: 'report-1',
  chatRoomId: ROOM_ID,
  subTopicId: 'sub-1',
  superTopicId: 'super-1',
  startTime: '2024-01-15T10:00:00Z',
  endTime: '2024-01-15T11:00:00Z',
  durationMinutes: 60,
  participantCount: 3,
  roomAuthorityScore: 75,
  conclusions: ['מסקנה אחת', 'מסקנה שנייה', 'מסקנה שלישית', 'מסקנה רביעית', 'מסקנה חמישית'],
  truthQualityIndex: 7,
  truthQualityNote: null,
  deltaAnalysis: { assumptions: [] },
  references: [],
  consensusLevel: 80,
  systemPromptLink: '',
  createdAt: '2024-01-15T11:00:00Z',
  subTopicName: 'נושא בדיקה',
  assumptionsDocumentLink: `/data/assumptions/${BASELINE_ID}`,
};

describe('ReportView tabs', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.mocked(api.getRoomState).mockResolvedValue({
      baselineAssumptionsId: BASELINE_ID,
    });
  });

  it('should render analytical and baseline tabs', () => {
    render(<ReportView report={mockReport} />);

    expect(screen.getByRole('tab', { name: 'דוח אנליטי' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'הנחות יסוד' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'דוח אנליטי' })).toHaveAttribute('aria-selected', 'true');
  });

  it('should show analytical content by default', () => {
    render(<ReportView report={mockReport} />);
    expect(screen.getByRole('heading', { name: 'מסקנות עיקריות' })).toBeInTheDocument();
  });

  it('should not render external assumptions document link', () => {
    render(<ReportView report={mockReport} />);
    expect(screen.queryByRole('link', { name: 'מסמך הנחות' })).not.toBeInTheDocument();
  });

  it('should load baseline assumptions when tab is selected', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          roomId: ROOM_ID,
          subTopicId: 'sub-1',
          capturedAt: '2024-01-15T09:00:00Z',
          assumptions: ['הנחה ראשונה מהמשתמש', 'הנחה שנייה מהמשתמש'],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    render(<ReportView report={mockReport} />);
    fireEvent.click(screen.getByRole('tab', { name: 'הנחות יסוד' }));

    await waitFor(() => {
      expect(screen.getByText('הנחה ראשונה מהמשתמש')).toBeInTheDocument();
    });

    expect(api.getRoomState).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledWith(
      `/data/assumptions/${BASELINE_ID}?roomId=${ROOM_ID}`,
      expect.objectContaining({
        method: 'GET',
        headers: { Accept: 'application/json' },
      })
    );
    expect(screen.getByText('הנחה שנייה מהמשתמש')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'מסקנות עיקריות' })).not.toBeInTheDocument();
  });

  it('should show loading state then error when fetch fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('Not found', { status: 404 })
    );

    render(<ReportView report={mockReport} />);
    fireEvent.click(screen.getByRole('tab', { name: 'הנחות יסוד' }));

    expect(screen.getByText('טוען הנחות יסוד...')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('לא ניתן לטעון את מסמך הנחות היסוד.')).toBeInTheDocument();
    });
  });

  it('should show empty state when assumptions array is empty', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          roomId: ROOM_ID,
          subTopicId: 'sub-1',
          capturedAt: '2024-01-15T09:00:00Z',
          assumptions: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    render(<ReportView report={mockReport} />);
    fireEvent.click(screen.getByRole('tab', { name: 'הנחות יסוד' }));

    await waitFor(() => {
      expect(screen.getByText('אין הנחות יסוד לדוח זה')).toBeInTheDocument();
    });
  });

  it('should load baseline assumptions from document link when chatRoomId is missing', async () => {
    vi.mocked(api.getRoomState).mockClear();
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          roomId: ROOM_ID,
          subTopicId: 'sub-1',
          capturedAt: '2024-01-15T09:00:00Z',
          assumptions: ['הנחה ממסמך קיים'],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const reportWithoutRoom = { ...mockReport, chatRoomId: '' };
    render(<ReportView report={reportWithoutRoom} />);

    expect(screen.getByRole('tab', { name: 'הנחות יסוד' })).not.toBeDisabled();
    fireEvent.click(screen.getByRole('tab', { name: 'הנחות יסוד' }));

    await waitFor(() => {
      expect(screen.getByText('הנחה ממסמך קיים')).toBeInTheDocument();
    });

    expect(api.getRoomState).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledWith(
      `/data/assumptions/${BASELINE_ID}`,
      expect.objectContaining({
        method: 'GET',
        headers: { Accept: 'application/json' },
      })
    );
  });
});
