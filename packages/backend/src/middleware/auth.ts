import { Request, Response, NextFunction } from 'express';
import { validateSession } from '../services/session-manager.js';

/**
 * Middleware: validates session token from X-Session-Token header.
 * PRIVACY: Does NOT log the token value or any request details.
 */
export async function requireSession(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = req.headers['x-session-token'] as string;

  if (!token) {
    res.status(401).json({ error: 'Session token required' });
    return;
  }

  try {
    const isValid = await validateSession(token);
    if (!isValid) {
      res.status(401).json({ error: 'Invalid or expired session' });
      return;
    }
    next();
  } catch {
    res.status(503).json({ error: 'Service temporarily unavailable' });
  }
}
