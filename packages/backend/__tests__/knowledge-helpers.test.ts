import { describe, it, expect } from 'vitest';
import { groupReportsHierarchically, ReportSummaryRow } from '../src/services/knowledge-helpers.js';

function makeRow(overrides: Partial<ReportSummaryRow> = {}): ReportSummaryRow {
  return {
    id: 'report-1',
    super_topic_id: 'st-1',
    super_topic_name: 'Alpha Topic',
    sub_topic_id: 'sub-1',
    sub_topic_name: 'Sub Alpha',
    conclusions: ['conclusion'],
    created_at: '2024-01-15T10:00:00Z',
    participant_count: 3,
    consensus_level: 75,
    duration_minutes: 30,
    start_time: '2024-01-15T09:00:00Z',
    end_time: '2024-01-15T09:30:00Z',
    participant_ratings: [],
    system_prompt_link: null,
    room_authority_score: null,
    truth_quality_index: null,
    truth_quality_note: null,
    delta_analysis: null,
    report_references: [],
    is_minimal: false,
    authority_rating: null,
    discussion_rating: null,
    source_links: [],
    assumptions_document_link: null,
    ...overrides,
  };
}

describe('groupReportsHierarchically', () => {
  it('returns empty array for empty input', () => {
    const result = groupReportsHierarchically([]);
    expect(result).toEqual([]);
  });

  it('groups a single report correctly', () => {
    const rows = [makeRow()];
    const result = groupReportsHierarchically(rows);

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('st-1');
    expect(result[0].name).toBe('Alpha Topic');
    expect(result[0].subTopics).toHaveLength(1);
    expect(result[0].subTopics[0].id).toBe('sub-1');
    expect(result[0].subTopics[0].name).toBe('Sub Alpha');
    expect(result[0].subTopics[0].reports).toHaveLength(1);
    expect(result[0].subTopics[0].reports[0].id).toBe('report-1');
  });

  it('sorts super topics alphabetically by name', () => {
    const rows = [
      makeRow({ super_topic_id: 'st-2', super_topic_name: 'Zebra', id: 'r1' }),
      makeRow({ super_topic_id: 'st-1', super_topic_name: 'Alpha', id: 'r2' }),
      makeRow({ super_topic_id: 'st-3', super_topic_name: 'Mango', id: 'r3' }),
    ];
    const result = groupReportsHierarchically(rows);

    expect(result).toHaveLength(3);
    expect(result[0].name).toBe('Alpha');
    expect(result[1].name).toBe('Mango');
    expect(result[2].name).toBe('Zebra');
  });

  it('sorts sub topics alphabetically by name within each super topic', () => {
    const rows = [
      makeRow({ sub_topic_id: 'sub-2', sub_topic_name: 'Zoo', id: 'r1' }),
      makeRow({ sub_topic_id: 'sub-1', sub_topic_name: 'Apple', id: 'r2' }),
      makeRow({ sub_topic_id: 'sub-3', sub_topic_name: 'Banana', id: 'r3' }),
    ];
    const result = groupReportsHierarchically(rows);

    expect(result).toHaveLength(1);
    const subTopics = result[0].subTopics;
    expect(subTopics).toHaveLength(3);
    expect(subTopics[0].name).toBe('Apple');
    expect(subTopics[1].name).toBe('Banana');
    expect(subTopics[2].name).toBe('Zoo');
  });

  it('sorts reports by created_at descending within each sub topic', () => {
    const rows = [
      makeRow({ id: 'r1', created_at: '2024-01-10T10:00:00Z' }),
      makeRow({ id: 'r2', created_at: '2024-01-20T10:00:00Z' }),
      makeRow({ id: 'r3', created_at: '2024-01-15T10:00:00Z' }),
    ];
    const result = groupReportsHierarchically(rows);

    const reports = result[0].subTopics[0].reports;
    expect(reports).toHaveLength(3);
    expect(reports[0].id).toBe('r2'); // newest
    expect(reports[1].id).toBe('r3');
    expect(reports[2].id).toBe('r1'); // oldest
  });

  it('groups multiple reports under the same sub topic', () => {
    const rows = [
      makeRow({ id: 'r1', created_at: '2024-01-10T10:00:00Z' }),
      makeRow({ id: 'r2', created_at: '2024-01-12T10:00:00Z' }),
    ];
    const result = groupReportsHierarchically(rows);

    expect(result).toHaveLength(1);
    expect(result[0].subTopics).toHaveLength(1);
    expect(result[0].subTopics[0].reports).toHaveLength(2);
  });

  it('groups multiple sub topics under the same super topic', () => {
    const rows = [
      makeRow({ sub_topic_id: 'sub-1', sub_topic_name: 'Sub A', id: 'r1' }),
      makeRow({ sub_topic_id: 'sub-2', sub_topic_name: 'Sub B', id: 'r2' }),
    ];
    const result = groupReportsHierarchically(rows);

    expect(result).toHaveLength(1);
    expect(result[0].subTopics).toHaveLength(2);
  });

  it('handles complex multi-level grouping', () => {
    const rows = [
      makeRow({ super_topic_id: 'st-1', super_topic_name: 'Politics', sub_topic_id: 'sub-1', sub_topic_name: 'Elections', id: 'r1', created_at: '2024-01-10T10:00:00Z' }),
      makeRow({ super_topic_id: 'st-1', super_topic_name: 'Politics', sub_topic_id: 'sub-1', sub_topic_name: 'Elections', id: 'r2', created_at: '2024-01-15T10:00:00Z' }),
      makeRow({ super_topic_id: 'st-1', super_topic_name: 'Politics', sub_topic_id: 'sub-2', sub_topic_name: 'Diplomacy', id: 'r3', created_at: '2024-01-12T10:00:00Z' }),
      makeRow({ super_topic_id: 'st-2', super_topic_name: 'Economy', sub_topic_id: 'sub-3', sub_topic_name: 'Markets', id: 'r4', created_at: '2024-01-20T10:00:00Z' }),
    ];
    const result = groupReportsHierarchically(rows);

    // Super topics sorted alphabetically
    expect(result).toHaveLength(2);
    expect(result[0].name).toBe('Economy');
    expect(result[1].name).toBe('Politics');

    // Economy has 1 sub topic
    expect(result[0].subTopics).toHaveLength(1);
    expect(result[0].subTopics[0].name).toBe('Markets');
    expect(result[0].subTopics[0].reports).toHaveLength(1);

    // Politics has 2 sub topics sorted alphabetically
    expect(result[1].subTopics).toHaveLength(2);
    expect(result[1].subTopics[0].name).toBe('Diplomacy');
    expect(result[1].subTopics[1].name).toBe('Elections');

    // Elections reports sorted by created_at DESC
    expect(result[1].subTopics[1].reports[0].id).toBe('r2'); // newer
    expect(result[1].subTopics[1].reports[1].id).toBe('r1'); // older
  });

  it('preserves report fields in output', () => {
    const rows = [makeRow({
      id: 'r1',
      authority_rating: 7,
      discussion_rating: 8,
      source_links: ['https://example.com'],
      assumptions_document_link: 'https://docs.example.com/assumptions',
      participant_count: 5,
      consensus_level: 80,
    })];

    const result = groupReportsHierarchically(rows);
    const report = result[0].subTopics[0].reports[0];

    expect(report.id).toBe('r1');
    expect(report.authority_rating).toBe(7);
    expect(report.discussion_rating).toBe(8);
    expect(report.source_links).toEqual(['https://example.com']);
    expect(report.assumptions_document_link).toBe('https://docs.example.com/assumptions');
    expect(report.participant_count).toBe(5);
    expect(report.consensus_level).toBe(80);
  });

  it('does not include super_topic_name or sub_topic_name in report output', () => {
    const rows = [makeRow()];
    const result = groupReportsHierarchically(rows);
    const report = result[0].subTopics[0].reports[0] as Record<string, unknown>;

    expect(report).not.toHaveProperty('super_topic_name');
    expect(report).not.toHaveProperty('sub_topic_name');
  });
});
