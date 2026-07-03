import { Router } from 'express';

const router = Router();

const APIFY_DATASET_ID = process.env.APIFY_DATASET_ID || 'XBtmoDQQdbydSFOPJ';
const APIFY_TOKEN = process.env.APIFY_TOKEN || '';
const TRENDS_API_URL = `https://api.apify.com/v2/datasets/${APIFY_DATASET_ID}/items?token=${APIFY_TOKEN}`;

// Cache: store response for 2 minutes for freshness
let cachedData: unknown[] | null = null;
let cacheTimestamp = 0;
const CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes

/**
 * GET /api/trends
 * Proxies the Apify trends dataset. Caches for 5 min.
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

    const data = await response.json() as unknown[];
    cachedData = data;
    cacheTimestamp = now;

    res.json(data);
  } catch (err) {
    console.error('[Trends] Failed to fetch:', err);
    // Return cached data if available, even if stale
    if (cachedData) {
      res.json(cachedData);
    } else {
      res.status(502).json({ error: 'Failed to fetch trends data' });
    }
  }
});

export default router;
