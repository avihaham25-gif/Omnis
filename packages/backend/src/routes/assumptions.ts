import { Router } from 'express';
import {
  getBaselineAssumptions,
  isSafeAssumptionsFilename,
} from '../services/baseline-assumptions.js';

const router = Router();

/**
 * GET /data/assumptions/:filename
 * Serves a baseline assumptions JSON document captured at room creation.
 * PUBLIC: No auth — documents contain only thematic starting points, no PII.
 *
 * :filename must be exactly "{uuid}.json" (Express matches the full segment including extension).
 */
router.get('/assumptions/:filename', async (req, res) => {
  let { filename } = req.params;

  try {
    filename = decodeURIComponent(filename);
  } catch {
    res.status(400).json({ error: 'Invalid filename encoding' });
    return;
  }

  if (!isSafeAssumptionsFilename(filename)) {
    console.warn(`[AssumptionsRoute] Rejected unsafe filename param: "${filename}"`);
    res.status(404).json({ error: 'Assumptions document not found' });
    return;
  }

  const fallbackRoomId =
    typeof req.query.roomId === 'string' && req.query.roomId.trim().length > 0
      ? req.query.roomId.trim()
      : undefined;

  const document = await getBaselineAssumptions(filename, {
    logMiss: true,
    fallbackRoomId,
  });

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.json(document);
});

export default router;
