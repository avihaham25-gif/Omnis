import { Router } from 'express';
import { createSession } from '../services/session-manager.js';

const router = Router();

/**
 * POST /api/session
 * Creates a new anonymous session.
 * PRIVACY: No request body needed, no IP stored, no headers logged.
 */
router.post('/', async (_req, res) => {
  try {
    const token = await createSession();
    res.status(201).json({ token });
  } catch {
    res.status(500).json({ error: 'Failed to create session' });
  }
});

export default router;
