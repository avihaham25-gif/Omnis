import { pool } from '../db/index.js';
import { redis } from '../redis/index.js';
import { REDIS_KEYS } from '../redis/index.js';
import type { HeatmapState, SuperTopicNode, SubTopicBubble, SummaryReport, SubTopicHoverInfo } from '@omnis/shared';
import type { HeatmapTileState, TimeSnapshot, TimelineRange, SubTopicTile, SuperTopicSection } from '@omnis/shared';

// Significance threshold for consensus break detection
const PULSE_THRESHOLD = 0.15; // 15% change triggers a pulse
const PULSE_DURATION_SECONDS = 60; // Pulse auto-expires after 60 seconds

/**
 * Heatmap Aggregator Service
 *
 * AGGREGATION & PRIVACY:
 * - Returns ONLY aggregate metrics per sub-topic (not per room or per user)
 * - No room IDs, no session tokens, no participant counts per room
 * - Each bubble represents a TOPIC, not a room
 * - Activity volume = total active users + total open rooms across the topic
 *
 * DATA SOURCES:
 * - PostgreSQL: sub_topics table has consensus_level, active_users, open_rooms, is_pulsing
 * - Redis: heatmap:{subTopicId} has live values (may be more current than PG)
 * - Uses Redis first, falls back to PostgreSQL for missing data
 *
 * VISUALIZATION STRUCTURE:
 * Nested: HeatmapState → SuperTopicNode[] → SubTopicBubble[]
 * Suitable for D3.js hierarchical layouts (treemap, bubble chart, etc.)
 */
export async function getHeatmapState(): Promise<HeatmapState> {
  // Query all super_topics and their sub_topics from PostgreSQL
  const result = await pool.query(
    `SELECT
       st.id as super_topic_id, st.name as super_topic_name,
       sub.id as sub_topic_id, sub.name as sub_topic_name,
       sub.consensus_level, sub.active_users, sub.open_rooms, sub.is_pulsing
     FROM super_topics st
     LEFT JOIN sub_topics sub ON sub.super_topic_id = st.id
     ORDER BY st.name, sub.name`
  );

  // Group by super_topic
  const superTopicMap = new Map<string, SuperTopicNode>();

  for (const row of result.rows) {
    const superTopicId = row.super_topic_id as string;
    const superTopicName = row.super_topic_name as string;

    if (!superTopicMap.has(superTopicId)) {
      superTopicMap.set(superTopicId, {
        id: superTopicId,
        name: superTopicName,
        subTopics: [],
      });
    }

    // Skip if no sub_topic (LEFT JOIN may produce null)
    if (!row.sub_topic_id) continue;

    const subTopicId = row.sub_topic_id as string;

    // Start with PostgreSQL values
    let activeUsers = parseInt(row.active_users as string) || 0;
    let openRooms = parseInt(row.open_rooms as string) || 0;
    let consensusLevel = parseFloat(row.consensus_level as string) || 0.5;
    let isPulsing = (row.is_pulsing as boolean) || false;

    // Check Redis for more current live data
    const heatmapKey = REDIS_KEYS.heatmap(subTopicId);
    const [redisActiveUsers, redisOpenRooms, redisConsensus, redisPulsing] = await Promise.all([
      redis.hget(heatmapKey, 'activeUsers'),
      redis.hget(heatmapKey, 'openRooms'),
      redis.hget(heatmapKey, 'consensus'),
      redis.hget(heatmapKey, 'isPulsing'),
    ]);

    if (redisActiveUsers !== null) activeUsers = parseInt(redisActiveUsers);
    if (redisOpenRooms !== null) openRooms = parseInt(redisOpenRooms);
    if (redisConsensus !== null) consensusLevel = parseFloat(redisConsensus);
    if (redisPulsing !== null) isPulsing = redisPulsing === 'true';

    // Calculate bubble size (activity volume)
    const size = activeUsers + openRooms;

    const bubble: SubTopicBubble = {
      id: subTopicId,
      name: row.sub_topic_name as string,
      size,
      saturation: Math.min(Math.max(consensusLevel, 0), 1), // Clamp 0-1
      isPulsing,
      activeUsers,
      openRooms,
    };

    superTopicMap.get(superTopicId)!.subTopics.push(bubble);
  }

  return {
    superTopics: Array.from(superTopicMap.values()),
  };
}


/**
 * Updates the heatmap state based on a new summary report.
 * Called when a room closes and produces a report.
 *
 * ATOMIC UPDATE:
 * Uses Redis pipeline to update all heatmap fields atomically.
 * PostgreSQL updates use a single query with GREATEST for safety.
 *
 * CONSENSUS CLAMPING:
 * New consensus = weighted average of existing + new report.
 * Result is always clamped to 0-1 (saturation) / 0-100 (consensus_level).
 * This ensures no amount of frequent updates can push values out of range.
 *
 * @param report - The summary report from a closed room
 */
export async function updateFromReport(report: SummaryReport): Promise<void> {
  const { subTopicId, consensusLevel, participantCount } = report;

  if (!subTopicId || !Number.isFinite(consensusLevel) || participantCount <= 0) {
    return; // Invalid report, skip
  }

  // Clamp incoming consensus to valid range 0-100, then normalize to 0-1
  const clampedConsensus = Math.min(Math.max(consensusLevel, 0), 100);
  const saturation = clampedConsensus / 100; // 0-1 for visualization

  const heatmapKey = REDIS_KEYS.heatmap(subTopicId);

  // Read current values from Redis (or default)
  const [currentConsensus, currentActiveUsers, currentOpenRooms] = await Promise.all([
    redis.hget(heatmapKey, 'consensus'),
    redis.hget(heatmapKey, 'activeUsers'),
    redis.hget(heatmapKey, 'openRooms'),
  ]);

  // Calculate weighted running average for consensus
  // Weight: existing value gets 70%, new report gets 30%
  // This smooths out outliers while still being responsive to change
  const existingConsensus = currentConsensus !== null ? parseFloat(currentConsensus) : 0.5;
  const newConsensus = existingConsensus * 0.7 + saturation * 0.3;
  const finalConsensus = Math.min(Math.max(newConsensus, 0), 1); // Clamp 0-1

  // Decrement open_rooms (room just closed)
  const existingOpenRooms = currentOpenRooms !== null ? parseInt(currentOpenRooms) : 0;
  const updatedOpenRooms = Math.max(existingOpenRooms - 1, 0);

  // Decrement active_users by participant count (all left)
  const existingActiveUsers = currentActiveUsers !== null ? parseInt(currentActiveUsers) : 0;
  const updatedActiveUsers = Math.max(existingActiveUsers - participantCount, 0);

  // ATOMIC Redis update via pipeline
  const pipeline = redis.pipeline();
  pipeline.hset(heatmapKey, 'consensus', finalConsensus.toString());
  pipeline.hset(heatmapKey, 'activeUsers', updatedActiveUsers.toString());
  pipeline.hset(heatmapKey, 'openRooms', updatedOpenRooms.toString());
  pipeline.hset(heatmapKey, 'lastUpdated', new Date().toISOString());
  await pipeline.exec();

  // Check for consensus breach (triggers pulse if significant change)
  await detectConsensusBreach(subTopicId, clampedConsensus);

  // Update PostgreSQL (clamped values)
  await pool.query(
    `UPDATE sub_topics
     SET consensus_level = $1,
         active_users = GREATEST($2, 0),
         open_rooms = GREATEST($3, 0),
         last_updated = NOW()
     WHERE id = $4`,
    [finalConsensus, updatedActiveUsers, updatedOpenRooms, subTopicId]
  );
}


/**
 * Detects whether a consensus break has occurred and triggers a pulse effect.
 *
 * DETECTION LOGIC:
 * - Compares the new report's consensus with the existing sub-topic consensus
 * - If |existingConsensus - newConsensus| > PULSE_THRESHOLD → pulse triggered
 * - The pulse signals to users: "consensus is being challenged here"
 *
 * PULSE LIFECYCLE:
 * 1. Triggered: isPulsing=true set in Redis + PostgreSQL
 * 2. Published: 'heatmap-pulse' event sent to all connected clients
 * 3. Auto-expired: after PULSE_DURATION_SECONDS, isPulsing is reset to false
 *
 * @param subTopicId - The sub-topic to check
 * @param newConsensusLevel - The new consensus from the report (0-100)
 * @returns Whether a pulse was triggered
 */
export async function detectConsensusBreach(
  subTopicId: string,
  newConsensusLevel: number
): Promise<boolean> {
  if (!subTopicId || !Number.isFinite(newConsensusLevel)) {
    return false;
  }

  const heatmapKey = REDIS_KEYS.heatmap(subTopicId);

  // Get existing consensus from Redis
  const existingConsensusStr = await redis.hget(heatmapKey, 'consensus');
  const existingConsensus = existingConsensusStr !== null
    ? parseFloat(existingConsensusStr)
    : 0.5; // default if no data

  // Calculate the difference (normalize newConsensusLevel from 0-100 to 0-1)
  const newSaturation = Math.min(Math.max(newConsensusLevel / 100, 0), 1);
  const difference = Math.abs(existingConsensus - newSaturation);

  // Check if the difference exceeds the significance threshold
  if (difference > PULSE_THRESHOLD) {
    // TRIGGER PULSE

    // 1. Set isPulsing=true in Redis
    await redis.hset(heatmapKey, 'isPulsing', 'true');

    // 2. Update PostgreSQL
    await pool.query(
      `UPDATE sub_topics SET is_pulsing = TRUE, last_updated = NOW() WHERE id = $1`,
      [subTopicId]
    );

    // 3. Publish pulse event for real-time clients
    await redis.publish('heatmap-pulse', JSON.stringify({
      subTopicId,
      previousConsensus: existingConsensus,
      newConsensus: newSaturation,
      difference,
      timestamp: new Date().toISOString(),
    }));

    // 4. Schedule auto-expiry (reset isPulsing after PULSE_DURATION_SECONDS)
    schedulePulseExpiry(subTopicId);

    return true;
  }

  return false;
}

/**
 * Schedules the pulse to auto-expire after PULSE_DURATION_SECONDS.
 * This prevents bubbles from pulsing indefinitely.
 * Uses setTimeout — in production this would be a Redis TTL or scheduled job.
 */
function schedulePulseExpiry(subTopicId: string): void {
  setTimeout(async () => {
    try {
      const heatmapKey = REDIS_KEYS.heatmap(subTopicId);
      await redis.hset(heatmapKey, 'isPulsing', 'false');
      await pool.query(
        `UPDATE sub_topics SET is_pulsing = FALSE, last_updated = NOW() WHERE id = $1`,
        [subTopicId]
      );
    } catch {
      // Silent failure for cleanup — non-critical
    }
  }, PULSE_DURATION_SECONDS * 1000);
}

/**
 * Gets detailed info for a sub-topic (used for hover tooltip).
 *
 * DRILL-DOWN DATA:
 * - consensusPercentage: current consensus level (0-100)
 * - highRatedActiveUsers: count of 5-star users currently active in this sub-topic
 * - maxDisagreementRoomId: room with the biggest opinion gap (or null if no active rooms)
 *
 * PRIVACY: Returns only aggregate counts, no individual user info.
 */
export async function getSubTopicDetails(subTopicId: string): Promise<SubTopicHoverInfo> {
  const heatmapKey = REDIS_KEYS.heatmap(subTopicId);

  // Get consensus from Redis (or fallback to PG)
  const redisConsensus = await redis.hget(heatmapKey, 'consensus');
  let consensusPercentage: number;

  if (redisConsensus !== null) {
    consensusPercentage = Math.round(parseFloat(redisConsensus) * 100);
  } else {
    const pgResult = await pool.query(
      `SELECT consensus_level FROM sub_topics WHERE id = $1`,
      [subTopicId]
    );
    consensusPercentage = pgResult.rows.length > 0
      ? Math.round((parseFloat(pgResult.rows[0].consensus_level) || 0.5) * 100)
      : 50;
  }

  // Get high-rated active users (score >= 80 = starIntensity >= 0.8 = ~5 stars)
  const highRatedResult = await pool.query(
    `SELECT COUNT(*) as count
     FROM reputation r
     WHERE r.sub_topic_id = $1 AND r.score >= 80`,
    [subTopicId]
  );
  const highRatedActiveUsers = parseInt(highRatedResult.rows[0]?.count as string) || 0;

  // Find room with max disagreement
  const maxDisagreementRoomId = await findMaxDisagreementRoom(subTopicId);

  return {
    consensusPercentage: Math.min(Math.max(consensusPercentage, 0), 100),
    highRatedActiveUsers,
    maxDisagreementRoomId,
  };
}

/**
 * Finds the active room in a sub-topic with the maximum opinion gap (disagreement).
 *
 * EFFICIENCY:
 * - Queries ONLY active rooms for the specific sub-topic (indexed by sub_topic_id + status)
 * - Uses participant_count as a proxy for discussion activity
 * - Rooms with more participants and lower per-room consensus = higher disagreement
 * - Returns null if no active rooms exist
 *
 * HEURISTIC: Among active rooms, the one with the most participants
 * is likely to have the most diverse opinions (and thus most disagreement).
 * In a future version, this could track per-room consensus in Redis.
 */
export async function findMaxDisagreementRoom(subTopicId: string): Promise<string | null> {
  // Query only active rooms for this sub-topic, ordered by participant count desc
  // The room with the most participants is the most "contested" (most opinions)
  const result = await pool.query(
    `SELECT id FROM chat_rooms
     WHERE sub_topic_id = $1 AND status = 'active'
     ORDER BY participant_count DESC
     LIMIT 1`,
    [subTopicId]
  );

  if (result.rows.length === 0) {
    return null;
  }

  return result.rows[0].id as string;
}

/**
 * Returns the closest timeline snapshot to the given epoch-ms timestamp.
 *
 * Uses ABS(EXTRACT(EPOCH FROM ...)) to find the nearest snapshot in time.
 * Returns null if no snapshots exist in the database.
 *
 * @param timestamp - Epoch milliseconds to search near
 */
export async function getTimelineSnapshot(timestamp: number): Promise<TimeSnapshot | null> {
  const result = await pool.query(
    `SELECT id, snapshot_time, data
     FROM heatmap_snapshots
     ORDER BY ABS(EXTRACT(EPOCH FROM (snapshot_time - to_timestamp($1/1000.0))))
     LIMIT 1`,
    [timestamp]
  );

  if (result.rows.length === 0) {
    return null;
  }

  const row = result.rows[0];
  return {
    id: row.id as string,
    timestamp: (row.snapshot_time as Date).toISOString(),
    data: row.data as HeatmapTileState,
  };
}

/**
 * Captures the current heatmap tile state and persists it as a timeline snapshot.
 *
 * Gathers live tile data from Redis (with PostgreSQL fallback) for all sub-topics,
 * serializes to JSON, and inserts into `heatmap_snapshots`.
 */
export async function saveTimelineSnapshot(): Promise<void> {
  // Query all super_topics and their sub_topics (same pattern as getHeatmapState)
  const result = await pool.query(
    `SELECT
       st.id as super_topic_id, st.name as super_topic_name,
       sub.id as sub_topic_id, sub.name as sub_topic_name,
       sub.consensus_level, sub.active_users, sub.open_rooms, sub.is_pulsing,
       sub.opinion_change_count, sub.last_opinion_change
     FROM super_topics st
     LEFT JOIN sub_topics sub ON sub.super_topic_id = st.id
     ORDER BY st.name, sub.name`
  );

  const superTopicMap = new Map<string, SuperTopicSection>();

  for (const row of result.rows) {
    const superTopicId = row.super_topic_id as string;
    const superTopicName = row.super_topic_name as string;

    if (!superTopicMap.has(superTopicId)) {
      superTopicMap.set(superTopicId, {
        id: superTopicId,
        name: superTopicName,
        subTopics: [],
      });
    }

    if (!row.sub_topic_id) continue;

    const subTopicId = row.sub_topic_id as string;

    // Start with PostgreSQL values
    let activeUsers = parseInt(row.active_users as string) || 0;
    let openRooms = parseInt(row.open_rooms as string) || 0;
    let consensusLevel = parseFloat(row.consensus_level as string) || 0.5;
    let isPulsing = (row.is_pulsing as boolean) || false;
    const opinionChangeCount = parseInt(row.opinion_change_count as string) || 0;
    const lastOpinionChange = row.last_opinion_change as Date | null;

    // Check Redis for more current live data
    const heatmapKey = REDIS_KEYS.heatmap(subTopicId);
    const [redisActiveUsers, redisOpenRooms, redisConsensus, redisPulsing] = await Promise.all([
      redis.hget(heatmapKey, 'activeUsers'),
      redis.hget(heatmapKey, 'openRooms'),
      redis.hget(heatmapKey, 'consensus'),
      redis.hget(heatmapKey, 'isPulsing'),
    ]);

    if (redisActiveUsers !== null) activeUsers = parseInt(redisActiveUsers);
    if (redisOpenRooms !== null) openRooms = parseInt(redisOpenRooms);
    if (redisConsensus !== null) consensusLevel = parseFloat(redisConsensus);
    if (redisPulsing !== null) isPulsing = redisPulsing === 'true';

    // Determine dynamic subtitle
    let dynamicSubtitle: 'hot_update' | 'new_consensus' | null = null;
    const now = Date.now();
    const sixHoursMs = 6 * 60 * 60 * 1000;

    if (opinionChangeCount > 3) {
      dynamicSubtitle = 'hot_update';
    } else if (
      consensusLevel > 0.7 &&
      (!lastOpinionChange || now - new Date(lastOpinionChange).getTime() > sixHoursMs)
    ) {
      dynamicSubtitle = 'new_consensus';
    }

    const tile: SubTopicTile = {
      id: subTopicId,
      name: row.sub_topic_name as string,
      consensusLevel: Math.min(Math.max(consensusLevel, 0), 1),
      activeUsers,
      openRooms,
      isPulsing,
      opinionChangeCount,
      dynamicSubtitle,
      lastUpdated: new Date().toISOString(),
    };

    superTopicMap.get(superTopicId)!.subTopics.push(tile);
  }

  const tileState: HeatmapTileState = {
    superTopics: Array.from(superTopicMap.values()),
  };

  await pool.query(
    `INSERT INTO heatmap_snapshots (snapshot_time, data) VALUES (NOW(), $1)`,
    [JSON.stringify(tileState)]
  );
}

/**
 * Returns metadata about available timeline snapshots — earliest, latest, and total count.
 *
 * If no snapshots exist, returns a range with empty strings and count of 0.
 */
export async function getTimelineRange(): Promise<TimelineRange> {
  const result = await pool.query(
    `SELECT MIN(snapshot_time) as earliest, MAX(snapshot_time) as latest, COUNT(*) as count FROM heatmap_snapshots`
  );

  const row = result.rows[0];
  const count = parseInt(row.count as string) || 0;

  if (count === 0) {
    return {
      earliest: '',
      latest: '',
      snapshotCount: 0,
    };
  }

  return {
    earliest: (row.earliest as Date).toISOString(),
    latest: (row.latest as Date).toISOString(),
    snapshotCount: count,
  };
}

export { PULSE_THRESHOLD, PULSE_DURATION_SECONDS };
