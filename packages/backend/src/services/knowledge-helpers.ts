/**
 * Knowledge Base hierarchical grouping utilities.
 *
 * Takes flat DB rows from a JOIN query and produces the hierarchical
 * SuperTopicGroup > SubTopicGroup > ReportSummary structure required
 * by the GET /api/reports endpoint.
 */

export interface ReportSummaryRow {
  id: string;
  super_topic_id: string;
  super_topic_name: string;
  sub_topic_id: string;
  sub_topic_name: string;
  conclusions: unknown;
  created_at: string | Date;
  participant_count: number;
  consensus_level: number;
  duration_minutes: number;
  start_time: string | Date;
  end_time: string | Date;
  participant_ratings: unknown;
  system_prompt_link: string | null;
  room_authority_score: number | null;
  truth_quality_index: number | null;
  truth_quality_note: string | null;
  delta_analysis: unknown;
  report_references: unknown;
  is_minimal: boolean;
  authority_rating: number | null;
  discussion_rating: number | null;
  source_links: unknown;
  assumptions_document_link: string | null;
}

export interface ReportSummary {
  id: string;
  sub_topic_id: string;
  super_topic_id: string;
  conclusions: unknown;
  created_at: string | Date;
  participant_count: number;
  consensus_level: number;
  duration_minutes: number;
  start_time: string | Date;
  end_time: string | Date;
  participant_ratings: unknown;
  system_prompt_link: string | null;
  room_authority_score: number | null;
  truth_quality_index: number | null;
  truth_quality_note: string | null;
  delta_analysis: unknown;
  report_references: unknown;
  is_minimal: boolean;
  authority_rating: number | null;
  discussion_rating: number | null;
  source_links: unknown;
  assumptions_document_link: string | null;
}

export interface SubTopicGroup {
  id: string;
  name: string;
  reports: ReportSummary[];
}

export interface SuperTopicGroup {
  id: string;
  name: string;
  subTopics: SubTopicGroup[];
}

/**
 * Groups flat report rows into a hierarchical structure:
 * SuperTopicGroup[] > SubTopicGroup[] > ReportSummary[]
 *
 * Sorting:
 * - Super topics: alphabetically by name
 * - Sub topics (within each super topic): alphabetically by name
 * - Reports (within each sub topic): by created_at descending
 *
 * Empty nodes (super topics with no sub topics containing reports,
 * or sub topics with no reports) are excluded from the output.
 */
export function groupReportsHierarchically(rows: ReportSummaryRow[]): SuperTopicGroup[] {
  if (rows.length === 0) {
    return [];
  }

  // Build maps for grouping
  const superTopicMap = new Map<string, { id: string; name: string; subTopics: Map<string, { id: string; name: string; reports: ReportSummary[] }> }>();

  for (const row of rows) {
    // Get or create super topic entry
    let superTopic = superTopicMap.get(row.super_topic_id);
    if (!superTopic) {
      superTopic = {
        id: row.super_topic_id,
        name: row.super_topic_name,
        subTopics: new Map(),
      };
      superTopicMap.set(row.super_topic_id, superTopic);
    }

    // Get or create sub topic entry within super topic
    let subTopic = superTopic.subTopics.get(row.sub_topic_id);
    if (!subTopic) {
      subTopic = {
        id: row.sub_topic_id,
        name: row.sub_topic_name,
        reports: [],
      };
      superTopic.subTopics.set(row.sub_topic_id, subTopic);
    }

    // Add report to sub topic
    subTopic.reports.push(extractReportSummary(row));
  }

  // Convert maps to sorted arrays and filter empty nodes
  const result: SuperTopicGroup[] = [];

  for (const superTopic of superTopicMap.values()) {
    const subTopics: SubTopicGroup[] = [];

    for (const subTopic of superTopic.subTopics.values()) {
      // Skip sub topics with no reports
      if (subTopic.reports.length === 0) {
        continue;
      }

      // Sort reports by created_at descending
      subTopic.reports.sort((a, b) => {
        const dateA = new Date(a.created_at).getTime();
        const dateB = new Date(b.created_at).getTime();
        return dateB - dateA;
      });

      subTopics.push({
        id: subTopic.id,
        name: subTopic.name,
        reports: subTopic.reports,
      });
    }

    // Skip super topics with no sub topics (that have reports)
    if (subTopics.length === 0) {
      continue;
    }

    // Sort sub topics alphabetically by name
    subTopics.sort((a, b) => a.name.localeCompare(b.name));

    result.push({
      id: superTopic.id,
      name: superTopic.name,
      subTopics,
    });
  }

  // Sort super topics alphabetically by name
  result.sort((a, b) => a.name.localeCompare(b.name));

  return result;
}

/**
 * Extracts the report summary fields from a flat DB row,
 * excluding the joined topic name columns.
 */
function extractReportSummary(row: ReportSummaryRow): ReportSummary {
  return {
    id: row.id,
    sub_topic_id: row.sub_topic_id,
    super_topic_id: row.super_topic_id,
    conclusions: row.conclusions,
    created_at: row.created_at,
    participant_count: row.participant_count,
    consensus_level: row.consensus_level,
    duration_minutes: row.duration_minutes,
    start_time: row.start_time,
    end_time: row.end_time,
    participant_ratings: row.participant_ratings,
    system_prompt_link: row.system_prompt_link,
    room_authority_score: row.room_authority_score,
    truth_quality_index: row.truth_quality_index,
    truth_quality_note: row.truth_quality_note,
    delta_analysis: row.delta_analysis,
    report_references: row.report_references,
    is_minimal: row.is_minimal,
    authority_rating: row.authority_rating,
    discussion_rating: row.discussion_rating,
    source_links: row.source_links,
    assumptions_document_link: row.assumptions_document_link,
  };
}
