import { Router } from 'express';
import { pool } from '../db/index.js';
import { groupReportsHierarchically, ReportSummaryRow } from '../services/knowledge-helpers.js';

const router = Router();

const PAGE_SIZE = 20; // Fixed page size — prevents bulk scraping
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * GET /api/reports
 * Returns paginated hierarchical listing of summary reports grouped by super_topic > sub_topic.
 * PUBLIC: No auth required — accessible to any visitor.
 *
 * PRIVACY:
 * - Returns only thematic data (conclusions, consensus, participant count)
 * - Does NOT expose individual room IDs or session information
 * - Fixed page size prevents bulk data extraction
 * - No filtering by user/session (would leak behavior patterns)
 *
 * Query params:
 * - superTopicId (optional UUID, filter by super-topic)
 * - subTopicId (optional UUID, filter by sub-topic)
 * - page (number, default 1)
 */
router.get('/reports', async (req, res) => {
  const superTopicId = req.query.superTopicId as string | undefined;
  const superTopicName = req.query.superTopicName as string | undefined;
  const subTopicId = req.query.subTopicId as string | undefined;
  const page = Math.max(1, parseInt(req.query.page as string) || 1);

  // Validate UUID format for topic IDs (only if provided as UUID)
  if (superTopicId && !UUID_REGEX.test(superTopicId)) {
    res.status(400).json({ error: 'Invalid UUID format' });
    return;
  }
  if (subTopicId && !UUID_REGEX.test(subTopicId)) {
    res.status(400).json({ error: 'Invalid UUID format' });
    return;
  }

  const offset = (page - 1) * PAGE_SIZE;

  try {
    let query: string;
    let params: unknown[];
    let paramIndex = 1;

    const selectClause = `SELECT sr.id, sr.sub_topic_id, sr.super_topic_id,
               sr.start_time, sr.end_time, sr.duration_minutes,
               sr.participant_count, sr.participant_ratings,
               sr.conclusions, sr.consensus_level, sr.room_authority_score,
               sr.truth_quality_index, sr.truth_quality_note,
               sr.delta_analysis, sr.report_references, sr.is_minimal,
               sr.created_at, sr.authority_rating, sr.discussion_rating,
               sr.source_links, sr.assumptions_document_link,
               COALESCE(st.name, 'ללא קטגוריה') as super_topic_name,
               COALESCE(sub.name, 'כללי') as sub_topic_name
               FROM summary_reports sr
               LEFT JOIN super_topics st ON sr.super_topic_id = st.id
               LEFT JOIN sub_topics sub ON sr.sub_topic_id = sub.id`;

    const conditions: string[] = [];
    params = [];

    if (superTopicId) {
      conditions.push(`sr.super_topic_id = $${paramIndex++}`);
      params.push(superTopicId);
    }
    if (superTopicName) {
      conditions.push(`st.name = $${paramIndex++}`);
      params.push(superTopicName);
    }
    if (subTopicId) {
      conditions.push(`sr.sub_topic_id = $${paramIndex++}`);
      params.push(subTopicId);
    }

    const whereClause = conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : '';
    const orderClause = ` ORDER BY st.name ASC, sub.name ASC, sr.created_at DESC`;
    const limitClause = ` LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
    params.push(PAGE_SIZE + 1, offset); // Fetch one extra row to determine hasMore

    query = selectClause + whereClause + orderClause + limitClause;

    const result = await pool.query(query, params);

    console.log(`DEBUG: GET /api/reports — query returned ${result.rows.length} rows, page=${page}, params=`, JSON.stringify(params));

    // Determine if there are more results beyond this page
    const hasMore = result.rows.length > PAGE_SIZE;
    const rows = hasMore ? result.rows.slice(0, PAGE_SIZE) : result.rows;

    // Group into hierarchical structure
    const superTopics = groupReportsHierarchically(rows);

    res.json({
      superTopics,
      page,
      pageSize: PAGE_SIZE,
      hasMore,
    });
  } catch (err) {
    console.error('DEBUG: GET /api/reports FAILED:', err instanceof Error ? err.message : err);
    res.status(500).json({ error: 'Failed to load reports' });
  }
});

/**
 * GET /api/reports/search
 * Search reports by conclusions or sub-topic name.
 * PUBLIC: No auth required.
 *
 * Query params:
 * - query (string) — case-insensitive substring search on conclusions and sub_topic name
 * - superTopicId (optional UUID) — restrict results to a specific super topic
 * - page (number, default 1)
 *
 * If query is empty/missing, returns all reports (no filter applied).
 * Results are returned in hierarchical format (super_topic > sub_topic > reports).
 */
router.get('/reports/search', async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const query = (req.query.query as string | undefined) || '';
  const superTopicId = req.query.superTopicId as string | undefined;
  const superTopicName = req.query.superTopicName as string | undefined;
  const offset = (page - 1) * PAGE_SIZE;

  // Validate superTopicId UUID format if provided
  if (superTopicId && !UUID_REGEX.test(superTopicId)) {
    res.status(400).json({ error: 'Invalid UUID format' });
    return;
  }

  try {
    let sqlQuery: string;
    let params: unknown[];
    let paramIndex = 1;

    // Build WHERE conditions
    const conditions: string[] = [];

    if (query.trim()) {
      conditions.push(
        `(sr.conclusions::text ILIKE '%' || $${paramIndex} || '%' OR sub.name ILIKE '%' || $${paramIndex} || '%')`
      );
      paramIndex++;
    }

    if (superTopicId) {
      conditions.push(`sr.super_topic_id = $${paramIndex}`);
      paramIndex++;
    }

    if (superTopicName) {
      conditions.push(`st.name = $${paramIndex}`);
      paramIndex++;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    sqlQuery = `
      SELECT sr.id, sr.sub_topic_id, sr.super_topic_id, sr.start_time, sr.end_time,
             sr.duration_minutes, sr.participant_count, sr.participant_ratings,
             sr.conclusions, sr.consensus_level, sr.room_authority_score,
             sr.truth_quality_index, sr.truth_quality_note,
             sr.delta_analysis, sr.report_references, sr.is_minimal,
             sr.system_prompt_link, sr.created_at,
             sr.authority_rating, sr.discussion_rating, sr.source_links,
             sr.assumptions_document_link,
             COALESCE(st.name, 'ללא קטגוריה') as super_topic_name,
             COALESCE(sub.name, 'כללי') as sub_topic_name
      FROM summary_reports sr
      LEFT JOIN super_topics st ON sr.super_topic_id = st.id
      LEFT JOIN sub_topics sub ON sr.sub_topic_id = sub.id
      ${whereClause}
      ORDER BY st.name ASC, sub.name ASC, sr.created_at DESC
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
    `;

    // Build params array
    params = [];
    if (query.trim()) {
      params.push(query.trim());
    }
    if (superTopicId) {
      params.push(superTopicId);
    }
    if (superTopicName) {
      params.push(superTopicName);
    }
    params.push(PAGE_SIZE + 1, offset); // Fetch PAGE_SIZE + 1 to detect hasMore

    const result = await pool.query(sqlQuery, params);

    const hasMore = result.rows.length > PAGE_SIZE;
    const rows = hasMore ? result.rows.slice(0, PAGE_SIZE) : result.rows;

    const superTopics = groupReportsHierarchically(rows as ReportSummaryRow[]);

    res.json({
      superTopics,
      page,
      pageSize: PAGE_SIZE,
      hasMore,
    });
  } catch {
    res.status(500).json({ error: 'Failed to load reports' });
  }
});

/**
 * GET /api/reports/:id
 * Returns a specific summary report.
 * PUBLIC: No auth required.
 */
router.get('/reports/:id', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, chat_room_id, sub_topic_id, super_topic_id, start_time, end_time,
       duration_minutes, participant_count, participant_ratings,
       conclusions, consensus_level, room_authority_score,
       truth_quality_index, truth_quality_note,
       delta_analysis, report_references, is_minimal,
       system_prompt_link, created_at,
       authority_rating, discussion_rating, source_links, assumptions_document_link
       FROM summary_reports WHERE id = $1`,
      [req.params.id]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Report not found' });
      return;
    }

    res.json(result.rows[0]);
  } catch {
    res.status(500).json({ error: 'Failed to load report' });
  }
});

/**
 * GET /api/consensus/:subTopicId
 * Returns consensus statistics for a sub-topic.
 * PUBLIC: No auth required.
 */
router.get('/consensus/:subTopicId', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT agreement_percentage, total_reports, position_distribution, last_updated
       FROM consensus_stats WHERE sub_topic_id = $1`,
      [req.params.subTopicId]
    );

    if (result.rows.length === 0) {
      res.json({ agreement_percentage: 50, total_reports: 0, position_distribution: {} });
      return;
    }

    res.json(result.rows[0]);
  } catch {
    res.status(500).json({ error: 'Failed to load consensus stats' });
  }
});

export default router;
