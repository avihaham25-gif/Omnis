import { Router } from 'express';

const router = Router();

const APIFY_DATASET_ID = process.env.APIFY_DATASET_ID || '1kglvFrjayL79Gqov';
const APIFY_TOKEN = process.env.APIFY_TOKEN || '';
const TRENDS_API_URL = `https://api.apify.com/v2/datasets/${APIFY_DATASET_ID}/items?token=${APIFY_TOKEN}`;

// Minimum combined likes+retweets to display a tweet. Change as needed.
const MIN_ENGAGEMENT_THRESHOLD = 0;

// Cache: store response for 2 minutes for freshness
let cachedData: unknown[] | null = null;
let cacheTimestamp = 0;
const CACHE_TTL_MS = 2 * 60 * 1000;

/**
 * Checks if a tweet item has meaningful engagement above the threshold.
 * Safely handles missing/undefined stats.
 */
function hasEngagement(item: unknown): boolean {
  if (!item || typeof item !== 'object') return false;
  const stats = (item as Record<string, unknown>).stats as Record<string, unknown> | undefined;
  const likes = Number(stats?.likes ?? 0);
  const retweets = Number(stats?.retweets ?? 0);
  return (likes + retweets) > MIN_ENGAGEMENT_THRESHOLD;
}

/**
 * GET /api/trends
 * Proxies the Apify trends dataset. Filters out zero-engagement tweets.
 * Caches for 2 minutes.
 */
router.get('/', async (_req, res) => {
  try {
    const now = Date.now();
    if (cachedData && (now - cacheTimestamp) < CACHE_TTL_MS) {
      res.json(cachedData);
      return;
    }

    const response = await fetch(TRENDS_API_URL);
    if (!response.ok) {
      throw new Error(`Apify responded ${response.status}`);
    }

    const rawData = await response.json() as unknown[];
    const totalCount = rawData.length;

    // Apply engagement filter
    const filtered = rawData.filter(hasEngagement);

    // Safety net: if filter removes everything, return unfiltered data
    let finalData: unknown[];
    if (filtered.length === 0 && totalCount > 0) {
      console.warn(`[Trends] Engagement filter removed ALL ${totalCount} items (threshold: ${MIN_ENGAGEMENT_THRESHOLD}). Returning unfiltered data.`);
      finalData = rawData;
    } else {
      finalData = filtered;
      console.log(`[Trends] Engagement filter: ${totalCount} → ${filtered.length} items (threshold: ${MIN_ENGAGEMENT_THRESHOLD})`);
    }

    cachedData = finalData;
    cacheTimestamp = now;

    res.json(finalData);
  } catch (err) {
    console.error('[Trends] Failed to fetch:', err);
    if (cachedData) {
      res.json(cachedData);
    } else {
      res.status(502).json({ error: 'Failed to fetch trends data' });
    }
  }
});

export default router;
