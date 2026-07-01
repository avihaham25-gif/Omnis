/**
 * Tests for Knowledge Base UI components (tasks 21.1 – 21.3).
 *
 * D3 SVG rendering is not available in jsdom, so d3 is mocked at the module
 * level using the same pattern established in Heatmap.test.tsx.
 *
 * Privacy verification tests confirm that no individual alias-to-identity
 * mappings or session tokens are exposed in the DOM.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// ── Mock d3 (JSDOM cannot handle SVG / arc geometry) ─────────────────────────
vi.mock('d3', () => {
  // Build a fully chainable object where every method returns itself
  const makeChain = (): Record<string, (...args: unknown[]) => unknown> => {
    const obj: Record<string, (...args: unknown[]) => unknown> = {};
    const methods = [
      'attr', 'on', 'text', 'call', 'transition', 'duration',
      'remove', 'append', 'selectAll', 'select', 'sort',
      'value', 'innerRadius', 'outerRadius',
    ];
    methods.forEach(m => { obj[m] = vi.fn(() => obj); });
    obj['data'] = vi.fn(() => ({ join: vi.fn(() => obj) }));
    return obj;
  };

  // pie() returns a chainable builder whose .value().sort() still chains,
  // and when called as a function it returns an empty array (the pie layout).
  const makePieBuilder = () => {
    const pieBuilder = makeChain();
    // Calling the pie builder as a function (pie(data)) returns []
    const pieFn = vi.fn(() => []) as unknown as typeof pieBuilder;
    Object.assign(pieFn, pieBuilder);
    // .value() and .sort() must return a callable + chainable object
    (pieFn as Record<string, unknown>)['value'] = vi.fn(() => pieFn);
    (pieFn as Record<string, unknown>)['sort'] = vi.fn(() => pieFn);
    return pieFn;
  };

  return {
    select: vi.fn(() => ({
      ...makeChain(),
      selectAll: vi.fn(() => ({
        data: vi.fn(() => ({ join: vi.fn(() => makeChain()) })),
        remove: vi.fn(),
      })),
    })),
    pie: vi.fn(() => makePieBuilder()),
    arc: vi.fn(() => makeChain()),
  };
});

// ── Shared test data ──────────────────────────────────────────────────────────
const makeReport = (overrides: Partial<{
  id: string;
  sub_topic_id: string;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  participant_count: number;
  participant_ratings: Array<{ alias: number; subTopicStars: number }>;
  conclusions: string[];
  consensus_level: number;
}> = {}) => ({
  id: 'report-1',
  sub_topic_id: 'sub-geopolitics',
  start_time: '2024-01-15T10:00:00Z',
  end_time: '2024-01-15T11:00:00Z',
  duration_minutes: 60,
  participant_count: 4,
  participant_ratings: [
    { alias: 1, subTopicStars: 5 },
    { alias: 2, subTopicStars: 5 },
    { alias: 3, subTopicStars: 3 },
    { alias: 4, subTopicStars: 2 },
  ],
  conclusions: ['מסקנה ראשונה', 'מסקנה שנייה'],
  consensus_level: 0.75,
  ...overrides,
});

// ─────────────────────────────────────────────────────────────────────────────
// 21.2 — SummaryReportCard
// ─────────────────────────────────────────────────────────────────────────────
describe('SummaryReportCard (task 21.2)', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  async function getCard() {
    const mod = await import('../src/components/Knowledge/SummaryReportCard');
    return mod.SummaryReportCard;
  }

  it('should render report date', async () => {
    const SummaryReportCard = await getCard();
    render(
      <MemoryRouter>
        <SummaryReportCard
          report={makeReport({ start_time: '2024-01-15T10:00:00Z' })}
          isExpanded={false}
          onToggle={vi.fn()}
        />
      </MemoryRouter>,
    );
    // Date rendered via toLocaleDateString('he-IL') — check year at minimum
    expect(screen.getByText(/2024/)).toBeInTheDocument();
  });

  it('should render participant count', async () => {
    const SummaryReportCard = await getCard();
    render(
      <MemoryRouter>
        <SummaryReportCard
          report={makeReport({ participant_count: 4 })}
          isExpanded={false}
          onToggle={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText(/4 משתתפים/)).toBeInTheDocument();
  });

  it('should render consensus percentage', async () => {
    const SummaryReportCard = await getCard();
    render(
      <MemoryRouter>
        <SummaryReportCard
          report={makeReport({ consensus_level: 0.75 })}
          isExpanded={false}
          onToggle={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText('75%')).toBeInTheDocument();
  });

  it('should expand/collapse on click', async () => {
    const SummaryReportCard = await getCard();
    const onToggle = vi.fn();
    render(
      <MemoryRouter>
        <SummaryReportCard
          report={makeReport()}
          isExpanded={false}
          onToggle={onToggle}
        />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button'));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('should show conclusions when expanded', async () => {
    const SummaryReportCard = await getCard();
    render(
      <MemoryRouter>
        <SummaryReportCard
          report={makeReport({ conclusions: ['מסקנה ראשונה', 'מסקנה שנייה'] })}
          isExpanded={true}
          onToggle={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText('מסקנה ראשונה')).toBeInTheDocument();
    expect(screen.getByText('מסקנה שנייה')).toBeInTheDocument();
  });

  it('should NOT show conclusions when collapsed', async () => {
    const SummaryReportCard = await getCard();
    render(
      <MemoryRouter>
        <SummaryReportCard
          report={makeReport({ conclusions: ['מסקנה ראשונה'] })}
          isExpanded={false}
          onToggle={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByText('מסקנה ראשונה')).not.toBeInTheDocument();
  });

  it('should show star distribution aggregate (not individual aliases)', async () => {
    const SummaryReportCard = await getCard();
    render(
      <MemoryRouter>
        <SummaryReportCard
          report={makeReport({
            participant_ratings: [
              { alias: 1, subTopicStars: 5 },
              { alias: 2, subTopicStars: 5 },
              { alias: 3, subTopicStars: 3 },
            ],
          })}
          isExpanded={true}
          onToggle={vi.fn()}
        />
      </MemoryRouter>,
    );
    // Two 5-star participants — shown as "⭐⭐⭐⭐⭐ × 2"
    expect(screen.getByText(/× 2/)).toBeInTheDocument();
    // One 3-star participant — shown as "⭐⭐⭐ × 1"
    expect(screen.getByText(/× 1/)).toBeInTheDocument();
  });

  it('should NOT expose session tokens or aliases in the DOM', async () => {
    const SummaryReportCard = await getCard();
    const { container } = render(
      <MemoryRouter>
        <SummaryReportCard
          report={makeReport()}
          isExpanded={true}
          onToggle={vi.fn()}
        />
      </MemoryRouter>,
    );
    const html = container.innerHTML;
    // Alias numbers 1-5 should not appear as standalone participant identifiers
    // The only numbers displayed should be count or percentage values
    // Verify the word "alias" does not appear anywhere
    expect(html).not.toContain('alias');
    // Verify no "משתתף 1", "משתתף 2" etc. (participant identity labels)
    expect(html).not.toMatch(/משתתף [1-5]/);
  });

  it('should have article role for accessibility', async () => {
    const SummaryReportCard = await getCard();
    const { container } = render(
      <MemoryRouter>
        <SummaryReportCard report={makeReport()} isExpanded={false} onToggle={vi.fn()} />
      </MemoryRouter>,
    );
    expect(container.querySelector('[role="article"]')).toBeInTheDocument();
  });

  it('should show duration in minutes', async () => {
    const SummaryReportCard = await getCard();
    render(
      <MemoryRouter>
        <SummaryReportCard
          report={makeReport({ duration_minutes: 45 })}
          isExpanded={false}
          onToggle={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText(/45/)).toBeInTheDocument();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 21.1 — KnowledgePage
// ─────────────────────────────────────────────────────────────────────────────
describe('KnowledgePage (task 21.1)', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  async function getPage() {
    const mod = await import('../src/pages/KnowledgePage');
    return mod.KnowledgePage;
  }

  it('should show loading state initially', async () => {
    global.fetch = vi.fn().mockReturnValue(new Promise(() => {})); // never resolves
    const KnowledgePage = await getPage();
    render(
      <MemoryRouter>
        <KnowledgePage />
      </MemoryRouter>,
    );
    expect(screen.getByText('טוען דוחות...')).toBeInTheDocument();
  });

  it('should render reports after fetch', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      json: () =>
        Promise.resolve({
          reports: [
            makeReport({ id: 'r1', participant_count: 3 }),
            makeReport({ id: 'r2', participant_count: 5 }),
          ],
          page: 1,
          pageSize: 20,
          hasMore: false,
        }),
    });

    const KnowledgePage = await getPage();
    render(
      <MemoryRouter>
        <KnowledgePage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('3 משתתפים')).toBeInTheDocument());
    expect(screen.getByText('5 משתתפים')).toBeInTheDocument();
  });

  it('should show empty state when no reports', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      json: () =>
        Promise.resolve({
          reports: [],
          page: 1,
          pageSize: 20,
          hasMore: false,
        }),
    });

    const KnowledgePage = await getPage();
    render(
      <MemoryRouter>
        <KnowledgePage />
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(screen.getByText(/לא נמצאו דוחות/)).toBeInTheDocument(),
    );
  });

  it('should show pagination buttons', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      json: () =>
        Promise.resolve({ reports: [], page: 1, pageSize: 20, hasMore: false }),
    });

    const KnowledgePage = await getPage();
    render(
      <MemoryRouter>
        <KnowledgePage />
      </MemoryRouter>,
    );

    await waitFor(() => screen.getByText(/עמוד 1/));
    expect(screen.getByLabelText('עמוד קודם')).toBeInTheDocument();
    expect(screen.getByLabelText('עמוד הבא')).toBeInTheDocument();
  });

  it('should have filter input', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      json: () =>
        Promise.resolve({ reports: [], page: 1, pageSize: 20, hasMore: false }),
    });

    const KnowledgePage = await getPage();
    render(
      <MemoryRouter>
        <KnowledgePage />
      </MemoryRouter>,
    );

    const filterInput = screen.getByLabelText('סנן לפי נושא:');
    expect(filterInput).toBeInTheDocument();
    expect(filterInput.tagName).toBe('INPUT');
  });

  it('previous page button is disabled on page 1', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      json: () =>
        Promise.resolve({ reports: [], page: 1, pageSize: 20, hasMore: false }),
    });

    const KnowledgePage = await getPage();
    render(
      <MemoryRouter>
        <KnowledgePage />
      </MemoryRouter>,
    );

    await waitFor(() => screen.getByText(/עמוד 1/));
    expect(screen.getByLabelText('עמוד קודם')).toBeDisabled();
  });

  it('next page button is disabled when hasMore is false', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      json: () =>
        Promise.resolve({ reports: [], page: 1, pageSize: 20, hasMore: false }),
    });

    const KnowledgePage = await getPage();
    render(
      <MemoryRouter>
        <KnowledgePage />
      </MemoryRouter>,
    );

    await waitFor(() => screen.getByText(/עמוד 1/));
    expect(screen.getByLabelText('עמוד הבא')).toBeDisabled();
  });

  it('empty state mentions filter hint when filter is active', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      json: () =>
        Promise.resolve({ reports: [], page: 1, pageSize: 20, hasMore: false }),
    });

    const KnowledgePage = await getPage();
    render(
      <MemoryRouter>
        <KnowledgePage />
      </MemoryRouter>,
    );

    await waitFor(() => screen.getByLabelText('סנן לפי נושא:'));
    const filterInput = screen.getByLabelText('סנן לפי נושא:');
    fireEvent.change(filterInput, { target: { value: 'geopolitics' } });

    await waitFor(() =>
      expect(screen.getByText(/נסה לשנות את הסינון/)).toBeInTheDocument(),
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 21.3 — ConsensusPieChart
// ─────────────────────────────────────────────────────────────────────────────
describe('ConsensusPieChart (task 21.3)', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  async function getChart() {
    const mod = await import('../src/components/Knowledge/ConsensusPieChart');
    return mod.ConsensusPieChart;
  }

  it('should show loading skeleton before fetch resolves', async () => {
    global.fetch = vi.fn().mockReturnValue(new Promise(() => {}));
    const ConsensusPieChart = await getChart();
    const { container } = render(
      <MemoryRouter>
        <ConsensusPieChart subTopicId="sub-1" />
      </MemoryRouter>,
    );
    expect(container.querySelector('.animate-pulse')).toBeInTheDocument();
  });

  it('should render svg and total reports after fetch', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      json: () =>
        Promise.resolve({
          agreement_percentage: 72,
          total_reports: 15,
          position_distribution: {},
        }),
    });

    const ConsensusPieChart = await getChart();
    render(
      <MemoryRouter>
        <ConsensusPieChart subTopicId="sub-2" />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('15 דוחות')).toBeInTheDocument());
  });

  it('should have accessible aria-label on svg', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      json: () =>
        Promise.resolve({
          agreement_percentage: 60,
          total_reports: 8,
          position_distribution: {},
        }),
    });

    const ConsensusPieChart = await getChart();
    const { container } = render(
      <MemoryRouter>
        <ConsensusPieChart subTopicId="sub-3" />
      </MemoryRouter>,
    );

    // Wait until stats load (total_reports text appears)
    await waitFor(() => expect(screen.getByText('8 דוחות')).toBeInTheDocument());
    const svg = container.querySelector('svg');
    expect(svg).toBeTruthy();
    expect(svg?.getAttribute('aria-label')).toMatch(/קונצנזוס/);
    expect(svg?.getAttribute('role')).toBe('img');
  });

  it('should fetch from correct endpoint using subTopicId', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      json: () =>
        Promise.resolve({
          agreement_percentage: 50,
          total_reports: 5,
          position_distribution: {},
        }),
    });
    global.fetch = mockFetch;

    const ConsensusPieChart = await getChart();
    render(
      <MemoryRouter>
        <ConsensusPieChart subTopicId="my-subtopic" />
      </MemoryRouter>,
    );

    await waitFor(() => expect(mockFetch).toHaveBeenCalledWith('/api/consensus/my-subtopic'));
  });
});
