import { Router } from 'express';
import { pool } from '../db/index.js';

const router = Router();

const PAGE_SIZE = 20; // Fixed page size — prevents bulk scraping

/**
 * GET /api/reports
 * Returns paginated list of summary reports.
 * PUBLIC: No auth required — accessible to any visitor.
 *
 * PRIVACY:
 * - Returns only thematic data (conclusions, consensus, participant count)
 * - Does NOT expose individual room IDs or session information
 * - Fixed page size prevents bulk data extraction
 * - No filtering by user/session (would leak behavior patterns)
 *
 * Query params:
 * - page (number, default 1)
 * - subTopicId (optional, filter by sub-topic)
 */
router.get('/reports', async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const subTopicId = req.query.subTopicId as string | undefined;
  const offset = (page - 1) * PAGE_SIZE;

  try {
    let query: string;
    let params: unknown[];

    if (subTopicId) {
      query = `SELECT id, sub_topic_id, super_topic_id, start_time, end_time,
               duration_minutes, participant_count, participant_ratings,
               conclusions, consensus_level, created_at
               FROM summary_reports
               WHERE sub_topic_id = $1
               ORDER BY created_at DESC
               LIMIT $2 OFFSET $3`;
      params = [subTopicId, PAGE_SIZE, offset];
    } else {
      query = `SELECT id, sub_topic_id, super_topic_id, start_time, end_time,
               duration_minutes, participant_count, participant_ratings,
               conclusions, consensus_level, created_at
               FROM summary_reports
               ORDER BY created_at DESC
               LIMIT $1 OFFSET $2`;
      params = [PAGE_SIZE, offset];
    }

    const result = await pool.query(query, params);

    res.json({
      reports: result.rows,
      page,
      pageSize: PAGE_SIZE,
      hasMore: result.rows.length === PAGE_SIZE,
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
      `SELECT id, sub_topic_id, super_topic_id, start_time, end_time,
       duration_minutes, participant_count, participant_ratings,
       conclusions, consensus_level, system_prompt_link, created_at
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
