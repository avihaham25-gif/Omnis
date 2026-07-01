import { createHash } from 'node:crypto';
import { redis } from '../redis/index.js';
import { pool } from '../db/index.js';
import type { SessionToken, ReputationEvent, ReputationProfile, ReputationStar, SubTopicReputation, ReputationBreakdown } from '@omnis/shared';

// Score weights for different event types
const SCORE_WEIGHTS = {
  time_spent_per_minute: 0.1,    // 0.1 per minute (max ~6 pts/hour)
  like_received: 2.0,            // 2 points per like
  vote_received: 1.5,            // 1.5 points per vote received
  prompt_approved: 5.0,          // 5 points per approved prompt
} as const;

const MAX_SCORE = 100;

/**
 * Hashes a session token to session_hash for storage.
 * ANONYMITY: We NEVER store the raw token — only this one-way hash.
 */
export function hashSessionToken(token: SessionToken): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Redis key for cached reputation data.
 * Stores aggregated counters only — no individual event history.
 */
function reputationCacheKey(sessionHash: string, subTopicId: string): string {
  return `reputation:${sessionHash}:${subTopicId}`;
}

/**
 * Updates reputation for a session based on an event.
 *
 * AGGREGATIVE DESIGN (Anonymity):
 * - Redis stores ONLY running totals (likes_received: 5, not "liked by alias 3 at time X")
 * - No individual vote/like history is kept — only counters
 * - This prevents reconstructing who liked/voted for whom
 *
 * ASYNC PostgreSQL (Performance):
 * - Redis is updated synchronously (fast, for real-time display)
 * - PostgreSQL is updated asynchronously (fire-and-forget, for persistence)
 * - This ensures the WebSocket response is not blocked by DB writes
 *
 * @param sessionToken - The user's session token (will be hashed before storage)
 * @param event - The reputation event (time_spent, like_received, vote_received, prompt_approved)
 */
export async function updateReputation(
  sessionToken: SessionToken,
  event: ReputationEvent
): Promise<void> {
  const sessionHash = hashSessionToken(sessionToken);
  const { subTopicId } = event;
  const cacheKey = reputationCacheKey(sessionHash, subTopicId);

  // Update Redis aggregated counters (synchronous, fast)
  switch (event.type) {
    case 'time_spent':
      await redis.hincrby(cacheKey, 'time_spent_minutes', event.minutes);
      await redis.hincrbyfloat(cacheKey, 'score', event.minutes * SCORE_WEIGHTS.time_spent_per_minute);
      break;
    case 'like_received':
      await redis.hincrby(cacheKey, 'likes_received', 1);
      await redis.hincrbyfloat(cacheKey, 'score', SCORE_WEIGHTS.like_received);
      break;
    case 'vote_received':
      await redis.hincrby(cacheKey, 'votes_received', 1);
      await redis.hincrbyfloat(cacheKey, 'score', SCORE_WEIGHTS.vote_received);
      break;
    case 'prompt_approved':
      await redis.hincrby(cacheKey, 'prompts_approved', 1);
      await redis.hincrbyfloat(cacheKey, 'score', SCORE_WEIGHTS.prompt_approved);
      break;
  }

  // Cap score at MAX_SCORE in Redis
  const currentScore = await redis.hget(cacheKey, 'score');
  if (currentScore && parseFloat(currentScore) > MAX_SCORE) {
    await redis.hset(cacheKey, 'score', MAX_SCORE.toString());
  }

  // ASYNC PostgreSQL persistence (fire-and-forget — don't await)
  persistToPostgres(sessionHash, subTopicId, event).catch((err) => {
    // Log error without any user data
    console.error(`[Reputation] DB persist failed — subTopicId: ${subTopicId}, error: ${err instanceof Error ? err.name : 'unknown'}`);
  });
}

/**
 * Persists reputation update to PostgreSQL asynchronously.
 * Uses UPSERT (INSERT ... ON CONFLICT UPDATE) for idempotency.
 */
async function persistToPostgres(
  sessionHash: string,
  subTopicId: string,
  event: ReputationEvent
): Promise<void> {
  const incrementField = getIncrementField(event);
  const scoreIncrement = getScoreIncrement(event);

  await pool.query(
    `INSERT INTO reputation (session_hash, sub_topic_id, ${incrementField}, score, last_updated)
     VALUES ($1, $2, $3, LEAST($4, ${MAX_SCORE}), NOW())
     ON CONFLICT (session_hash, sub_topic_id)
     DO UPDATE SET
       ${incrementField} = reputation.${incrementField} + $3,
       score = LEAST(reputation.score + $4, ${MAX_SCORE}),
       last_updated = NOW()`,
    [sessionHash, subTopicId, getIncrementValue(event), scoreIncrement]
  );
}

function getIncrementField(event: ReputationEvent): string {
  switch (event.type) {
    case 'time_spent': return 'time_spent_minutes';
    case 'like_received': return 'likes_received';
    case 'vote_received': return 'votes_received';
    case 'prompt_approved': return 'prompts_approved';
  }
}

function getIncrementValue(event: ReputationEvent): number {
  return event.type === 'time_spent' ? event.minutes : 1;
}

function getScoreIncrement(event: ReputationEvent): number {
  switch (event.type) {
    case 'time_spent': return event.minutes * SCORE_WEIGHTS.time_spent_per_minute;
    case 'like_received': return SCORE_WEIGHTS.like_received;
    case 'vote_received': return SCORE_WEIGHTS.vote_received;
    case 'prompt_approved': return SCORE_WEIGHTS.prompt_approved;
  }
}

// Domain color mapping (matches design requirements)
const DOMAIN_COLORS: Record<string, { domain: string; color: string }> = {
  'geopolitics': { domain: 'גיאופוליטיקה', color: '#e53e3e' },
  'medicine': { domain: 'רפואה', color: '#3182ce' },
  'economics': { domain: 'כלכלה', color: '#38a169' },
  'technology': { domain: 'טכנולוגיה', color: '#805ad5' },
  'society': { domain: 'חברה', color: '#dd6b20' },
};

// Super topic ID → domain key mapping (from seed data)
const SUPER_TOPIC_DOMAINS: Record<string, string> = {
  'a1000000-0000-0000-0000-000000000001': 'geopolitics',
  'a1000000-0000-0000-0000-000000000002': 'medicine',
  'a1000000-0000-0000-0000-000000000003': 'economics',
  'a1000000-0000-0000-0000-000000000004': 'technology',
  'a1000000-0000-0000-0000-000000000005': 'society',
};

/**
 * Calculates the full reputation profile for a user (5 stars, one per domain).
 *
 * PRIVACY: Returns ONLY scores and intensities — no session_hash, no token, no identifying data.
 * The caller (API endpoint) knows the session token, but the returned object is safe to send to the client.
 *
 * Reads from PostgreSQL (grouped by super_topic via sub_topic).
 */
export async function calculateReputation(sessionToken: SessionToken): Promise<ReputationProfile> {
  const sessionHash = hashSessionToken(sessionToken);

  // Get all reputation entries from PostgreSQL (grouped by super_topic via sub_topic)
  const result = await pool.query(
    `SELECT st.super_topic_id, SUM(r.score) as total_score
     FROM reputation r
     JOIN sub_topics st ON r.sub_topic_id = st.id
     WHERE r.session_hash = $1
     GROUP BY st.super_topic_id`,
    [sessionHash]
  );

  // Build domain scores map
  const domainScores = new Map<string, number>();
  for (const row of result.rows) {
    const domain = SUPER_TOPIC_DOMAINS[row.super_topic_id as string];
    if (domain) {
      domainScores.set(domain, Math.min(parseFloat(row.total_score as string) || 0, MAX_SCORE));
    }
  }

  // Build stars array (5 domains)
  const stars: ReputationStar[] = Object.entries(DOMAIN_COLORS).map(([key, { domain, color }]) => {
    const score = domainScores.get(key) || 0;
    return {
      domain,
      color,
      intensity: score / MAX_SCORE, // Linear mapping: 0-1
      score,
    };
  });

  // Overall score = average of all domain scores
  const totalScore = stars.reduce((sum, star) => sum + star.score, 0);
  const overallScore = Math.min(totalScore / stars.length, MAX_SCORE);

  return {
    stars,
    overallScore,
  };
}

/**
 * Gets the reputation for a specific sub-topic.
 *
 * PRIVACY: Returns ONLY the score and intensity — no hash, no token.
 * Reads from Redis cache first for speed.
 */
export async function getSubTopicReputation(
  sessionToken: SessionToken,
  subTopicId: string
): Promise<SubTopicReputation> {
  const sessionHash = hashSessionToken(sessionToken);
  const cacheKey = `reputation:${sessionHash}:${subTopicId}`;

  // Try Redis cache first
  const cachedScore = await redis.hget(cacheKey, 'score');

  if (cachedScore !== null) {
    const score = Math.min(parseFloat(cachedScore), MAX_SCORE);
    return {
      subTopicId,
      score,
      starIntensity: score / MAX_SCORE,
    };
  }

  // Fallback to PostgreSQL
  const result = await pool.query(
    `SELECT score FROM reputation WHERE session_hash = $1 AND sub_topic_id = $2`,
    [sessionHash, subTopicId]
  );

  const score = result.rows.length > 0 ? Math.min(parseFloat(result.rows[0].score) || 0, MAX_SCORE) : 0;

  return {
    subTopicId,
    score,
    starIntensity: score / MAX_SCORE,
  };
}

/**
 * Gets the full reputation breakdown for a user (shown in the modal when clicking the star bar).
 *
 * PRIVACY:
 * - Returns ONLY aggregate statistics (totals) — no individual event history
 * - Does NOT expose score weights or calculation formula
 * - Does NOT include session_hash
 *
 * DATA SHOWN TO USER:
 * - Total time spent in discussions (minutes)
 * - Total likes received
 * - Total votes received on contributions
 * - Total approved prompt initiatives
 * - Per-sub-topic breakdown (score + intensity)
 *
 * This gives users a visual understanding of WHERE their reputation comes from
 * without revealing the exact scoring algorithm.
 */
export async function getReputationBreakdown(sessionToken: SessionToken): Promise<ReputationBreakdown> {
  const sessionHash = hashSessionToken(sessionToken);

  // Get all reputation records for this user from PostgreSQL
  const result = await pool.query(
    `SELECT sub_topic_id, score, time_spent_minutes, likes_received, votes_received, prompts_approved
     FROM reputation
     WHERE session_hash = $1`,
    [sessionHash]
  );

  // Aggregate totals
  let totalTimeSpent = 0;
  let totalLikes = 0;
  let totalVotes = 0;
  let totalPrompts = 0;
  const bySubTopic = new Map<string, SubTopicReputation>();

  for (const row of result.rows) {
    totalTimeSpent += parseInt(row.time_spent_minutes as string) || 0;
    totalLikes += parseInt(row.likes_received as string) || 0;
    totalVotes += parseInt(row.votes_received as string) || 0;
    totalPrompts += parseInt(row.prompts_approved as string) || 0;

    const score = Math.min(parseFloat(row.score as string) || 0, MAX_SCORE);
    bySubTopic.set(row.sub_topic_id as string, {
      subTopicId: row.sub_topic_id as string,
      score,
      starIntensity: score / MAX_SCORE,
    });
  }

  return {
    timeSpent: totalTimeSpent,
    likesReceived: totalLikes,
    votesReceived: totalVotes,
    approvedPromptInitiatives: totalPrompts,
    bySubTopic,
  };
}

export { SCORE_WEIGHTS, MAX_SCORE, DOMAIN_COLORS, SUPER_TOPIC_DOMAINS };
