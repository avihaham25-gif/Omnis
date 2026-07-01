import { v4 as uuidv4 } from 'uuid';
import { redis } from '../redis/index.js';
import { REDIS_KEYS, REDIS_TTL } from '../redis/index.js';
import type { SessionToken, NumericAlias } from '@omnis/shared';

/**
 * Anonymous Session Manager
 * SECURITY: Creates sessions with ZERO identifying information.
 * - No IP address stored
 * - No user-agent stored
 * - No location data
 * - No cookies linked to external identity
 * The session token is a random UUID v4 with no connection to the user's identity.
 */

/**
 * Creates a new anonymous session.
 * Generates a random UUID v4 token and stores only:
 * - createdAt timestamp
 * - lastActivity timestamp
 * TTL: 24 hours (auto-expires)
 */
export async function createSession(): Promise<SessionToken> {
  const token: SessionToken = uuidv4();
  const now = new Date().toISOString();

  const key = REDIS_KEYS.session(token);

  // Store ONLY timestamps - NO identifying data
  await redis.hset(key, {
    createdAt: now,
    lastActivity: now,
  });

  // Auto-expire after 24 hours for privacy
  await redis.expire(key, REDIS_TTL.SESSION);

  return token;
}

/**
 * Validates an existing session.
 * Returns true if the session exists in Redis (not expired).
 * Updates the lastActivity timestamp on successful validation.
 * Does NOT extend the TTL — sessions always expire 24h from creation.
 */
export async function validateSession(token: SessionToken): Promise<boolean> {
  const key = REDIS_KEYS.session(token);

  // Check if session exists
  const exists = await redis.exists(key);
  if (!exists) {
    return false;
  }

  // Update lastActivity (for reputation tracking purposes)
  await redis.hset(key, 'lastActivity', new Date().toISOString());

  return true;
}

/**
 * Assigns a unique numeric alias (1-5) to a session within a specific room.
 *
 * ANTI-TRACKING DESIGN:
 * - Aliases are per-room, NOT global. The same user gets a DIFFERENT alias in each room.
 * - Alias selection is randomized (not sequential) to prevent correlation between rooms.
 * - This prevents cross-room tracking even if someone observes multiple rooms.
 *
 * @returns The assigned alias, or null if the room is full (5 participants)
 */
export async function assignAlias(
  sessionToken: SessionToken,
  roomId: string
): Promise<NumericAlias | null> {
  const aliasesKey = REDIS_KEYS.aliases(roomId);

  // Check if this session already has an alias in this room
  const existingAlias = await redis.hget(aliasesKey, sessionToken);
  if (existingAlias) {
    return parseInt(existingAlias, 10) as NumericAlias;
  }

  // Get all currently assigned aliases in this room
  const allAliases = await redis.hvals(aliasesKey);
  const usedAliases = new Set(allAliases.map(a => parseInt(a, 10)));

  // Find available aliases (1-5)
  const allPossible: NumericAlias[] = [1, 2, 3, 4, 5];
  const available = allPossible.filter(a => !usedAliases.has(a));

  // Room is full
  if (available.length === 0) {
    return null;
  }

  // RANDOMIZED selection to prevent cross-room correlation
  const randomIndex = Math.floor(Math.random() * available.length);
  const assignedAlias = available[randomIndex];

  // Store the mapping: sessionToken -> alias number
  await redis.hset(aliasesKey, sessionToken, assignedAlias.toString());

  return assignedAlias;
}

/**
 * Gets the numeric alias for a session in a specific room.
 * Returns null if the session has no alias in that room.
 */
export async function getAlias(
  sessionToken: SessionToken,
  roomId: string
): Promise<NumericAlias | null> {
  const aliasesKey = REDIS_KEYS.aliases(roomId);
  const alias = await redis.hget(aliasesKey, sessionToken);

  if (!alias) {
    return null;
  }

  return parseInt(alias, 10) as NumericAlias;
}
