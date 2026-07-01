import { v4 as uuidv4 } from 'uuid';
import { redis } from '../redis/index.js';
import { REDIS_KEYS, serialize, deserialize, cleanupRoomData } from '../redis/index.js';
import { pool } from '../db/index.js';
import { assignAlias, getAlias } from './session-manager.js';
import type { Room, SystemPrompt, SessionToken, JoinResult, NumericAlias } from '@omnis/shared';

/**
 * Public room state visible to clients.
 * SECURITY: Contains NO session tokens or identifying information.
 * Only generic room metadata and numeric aliases.
 */
export interface PublicRoomState {
  id: string;
  subTopicId: string;
  systemPrompt: SystemPrompt;
  participants: NumericAlias[];  // Only alias numbers, NO tokens
  status: 'active' | 'voting' | 'closing';
  createdAt: string;
}

export interface LeaveRoomResult {
  /** Whether this was the last user (room is now closed) */
  roomClosed: boolean;
  /** The subTopicId (needed for summary generation if room closed) */
  subTopicId: string | null;
}

/**
 * Validates a SystemPrompt structure.
 * Rules: 1-5 clauses, each clause has content of 1-5 lines.
 */
export function validateSystemPrompt(prompt: SystemPrompt): { valid: boolean; error?: string } {
  if (!prompt || !prompt.clauses || !Array.isArray(prompt.clauses)) {
    return { valid: false, error: 'Prompt must have a clauses array' };
  }
  if (prompt.clauses.length < 1 || prompt.clauses.length > 5) {
    return { valid: false, error: 'Prompt must have 1-5 clauses' };
  }
  for (const clause of prompt.clauses) {
    if (!clause.content || typeof clause.content !== 'string') {
      return { valid: false, error: 'Each clause must have a content string' };
    }
    const lines = clause.content.split('\n');
    if (lines.length > 5) {
      return { valid: false, error: 'Each clause must have at most 5 lines' };
    }
  }
  return { valid: true };
}

/**
 * Validates founders array (1-5 session tokens).
 */
export function validateFounders(founders: SessionToken[]): { valid: boolean; error?: string } {
  if (!founders || !Array.isArray(founders)) {
    return { valid: false, error: 'Founders must be an array' };
  }
  if (founders.length < 1 || founders.length > 5) {
    return { valid: false, error: 'Founders must be 1-5 session tokens' };
  }
  return { valid: true };
}

/**
 * Creates a new chat room.
 *
 * ANONYMITY:
 * - The chat_rooms table in PostgreSQL stores ONLY room metadata (subTopicId, systemPrompt, status)
 * - It does NOT store founder session tokens or any user-identifying data
 * - The founders are only tracked in Redis (ephemeral) for the room's lifetime
 * - When the room closes, all Redis data is destroyed via cleanupRoomData()
 *
 * @throws Error if prompt or founders validation fails
 */
export async function createRoom(
  subTopicId: string,
  systemPrompt: SystemPrompt,
  founders: SessionToken[]
): Promise<Room> {
  // Validate inputs
  const promptValidation = validateSystemPrompt(systemPrompt);
  if (!promptValidation.valid) {
    throw new Error(promptValidation.error);
  }

  const foundersValidation = validateFounders(founders);
  if (!foundersValidation.valid) {
    throw new Error(foundersValidation.error);
  }

  const roomId = uuidv4();
  const now = new Date();

  // Store room metadata in PostgreSQL (NO session tokens stored here)
  await pool.query(
    `INSERT INTO chat_rooms (id, sub_topic_id, system_prompt, participant_count, status, created_at)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [roomId, subTopicId, JSON.stringify(systemPrompt), 0, 'active', now]
  );

  // Store ephemeral room state in Redis (includes founders for lifetime of room only)
  const roomKey = REDIS_KEYS.room(roomId);
  await redis.hset(roomKey, {
    participants: serialize([]),
    systemPrompt: serialize(systemPrompt),
    status: 'active',
    createdAt: now.toISOString(),
    founders: serialize(founders),
    subTopicId: subTopicId,
  });

  // Update sub_topic open_rooms count
  await pool.query(
    `UPDATE sub_topics SET open_rooms = open_rooms + 1, last_updated = NOW() WHERE id = $1`,
    [subTopicId]
  );

  const room: Room = {
    id: roomId,
    subTopicId,
    systemPrompt,
    participants: [],
    maxParticipants: 5,
    createdAt: now,
    founders,
  };

  return room;
}

/**
 * Lua script for atomic room join.
 * Checks capacity AND adds participant in a single atomic operation.
 * This prevents race conditions where two users try to join a room with 1 slot left.
 *
 * KEYS[1] = room:{roomId} (room state hash)
 * KEYS[2] = tabs:{sessionToken} (user's active tabs set)
 * ARGV[1] = sessionToken
 * ARGV[2] = max participants (5)
 * ARGV[3] = max tabs (5)
 * ARGV[4] = roomId
 *
 * Returns:
 *  "ok" — successfully reserved a slot
 *  "room_full" — room has 5 participants
 *  "tab_limit_reached" — user has 5 active tabs
 *  "already_joined" — user is already in the room
 *  "room_not_found" — room doesn't exist
 */
const JOIN_ROOM_LUA = `
  -- Check room exists
  local roomExists = redis.call('EXISTS', KEYS[1])
  if roomExists == 0 then
    return 'room_not_found'
  end

  -- Get current participants
  local participantsJson = redis.call('HGET', KEYS[1], 'participants')
  if not participantsJson then
    return 'room_not_found'
  end

  -- Check if user already in room (by checking tabs set)
  local alreadyInRoom = redis.call('SISMEMBER', KEYS[2], ARGV[4])
  if alreadyInRoom == 1 then
    return 'already_joined'
  end

  -- Check tab limit
  local tabCount = redis.call('SCARD', KEYS[2])
  if tabCount >= tonumber(ARGV[3]) then
    return 'tab_limit_reached'
  end

  -- Parse participants and check room capacity
  local count = 0
  for _ in string.gmatch(participantsJson, '%d+') do
    count = count + 1
  end

  if count >= tonumber(ARGV[2]) then
    return 'room_full'
  end

  -- Add room to user's tabs (atomically reserves the slot)
  redis.call('SADD', KEYS[2], ARGV[4])

  return 'ok'
`;

/**
 * Joins a user to a chat room with atomic capacity enforcement.
 *
 * Uses a Redis Lua script to atomically check:
 * 1. Room exists
 * 2. Room is not full (< 5 participants)
 * 3. User hasn't exceeded tab limit (< 5 active rooms)
 *
 * Then assigns a randomized alias and updates the participants list.
 */
export async function joinRoom(
  roomId: string,
  sessionToken: SessionToken
): Promise<JoinResult> {
  const roomKey = REDIS_KEYS.room(roomId);
  const tabsKey = REDIS_KEYS.tabs(sessionToken);

  // Atomic check via Lua script
  const result = await redis.eval(
    JOIN_ROOM_LUA,
    2, // number of KEYS
    roomKey,
    tabsKey,
    sessionToken,
    '5', // max participants
    '5', // max tabs
    roomId
  ) as string;

  if (result === 'room_full') {
    return { success: false, reason: 'room_full' };
  }
  if (result === 'tab_limit_reached') {
    return { success: false, reason: 'tab_limit_reached' };
  }
  if (result === 'room_not_found') {
    return { success: false, reason: 'room_full' };
  }
  if (result === 'already_joined') {
    // Return existing alias (idempotent behavior)
    const existingAlias = await getAlias(sessionToken, roomId);
    if (existingAlias) {
      return { success: true, alias: existingAlias };
    }
  }

  // Assign a randomized alias
  const alias = await assignAlias(sessionToken, roomId);
  if (!alias) {
    // Rollback: remove from tabs if alias assignment failed
    await redis.srem(tabsKey, roomId);
    return { success: false, reason: 'room_full' };
  }

  // Update participants list in room state
  const participantsJson = await redis.hget(roomKey, 'participants');
  const participants: NumericAlias[] = participantsJson
    ? deserialize<NumericAlias[]>(participantsJson)
    : [];
  participants.push(alias);
  await redis.hset(roomKey, 'participants', serialize(participants));

  // Update participant count in PostgreSQL
  await pool.query(
    `UPDATE chat_rooms SET participant_count = $1 WHERE id = $2`,
    [participants.length, roomId]
  );

  // Update sub_topic active_users count
  const subTopicId = await redis.hget(roomKey, 'subTopicId');
  if (subTopicId) {
    await pool.query(
      `UPDATE sub_topics SET active_users = active_users + 1, last_updated = NOW() WHERE id = $1`,
      [subTopicId]
    );
  }

  return { success: true, alias };
}

/**
 * Removes a user from a chat room.
 *
 * When the last participant leaves:
 * 1. Updates PostgreSQL: status='closed', closed_at=NOW()
 * 2. Decrements sub_topic counters (open_rooms, active_users)
 * 3. Calls cleanupRoomData() to permanently destroy ALL ephemeral Redis data
 *    (messages, aliases, room state) — ensuring complete anonymity
 * 4. Returns roomClosed=true so the caller can trigger Summary Generator
 *
 * ANONYMITY: After room closure, no trace of who participated remains in any storage.
 */
export async function leaveRoom(
  roomId: string,
  sessionToken: SessionToken
): Promise<LeaveRoomResult> {
  const roomKey = REDIS_KEYS.room(roomId);
  const tabsKey = REDIS_KEYS.tabs(sessionToken);

  // Get current room state
  const subTopicId = await redis.hget(roomKey, 'subTopicId');
  const participantsJson = await redis.hget(roomKey, 'participants');

  if (!participantsJson || !subTopicId) {
    return { roomClosed: false, subTopicId: null };
  }

  // Get this user's alias to remove from participants list
  const alias = await getAlias(sessionToken, roomId);

  // Remove user from participants list
  const participants: NumericAlias[] = deserialize<NumericAlias[]>(participantsJson);
  const updatedParticipants = participants.filter(a => a !== alias);

  // Remove room from user's active tabs
  await redis.srem(tabsKey, roomId);

  // Decrement active_users in sub_topic
  await pool.query(
    `UPDATE sub_topics SET active_users = GREATEST(active_users - 1, 0), last_updated = NOW() WHERE id = $1`,
    [subTopicId]
  );

  if (updatedParticipants.length === 0) {
    // LAST USER LEFT — close the room

    // Update PostgreSQL: mark room as closed
    await pool.query(
      `UPDATE chat_rooms SET status = 'closed', closed_at = NOW(), participant_count = 0 WHERE id = $1`,
      [roomId]
    );

    // Decrement open_rooms in sub_topic
    await pool.query(
      `UPDATE sub_topics SET open_rooms = GREATEST(open_rooms - 1, 0), last_updated = NOW() WHERE id = $1`,
      [subTopicId]
    );

    // CRITICAL: Destroy ALL ephemeral data in Redis
    // This removes: room state, messages, alias mappings
    // After this, no trace of who participated remains
    await cleanupRoomData(roomId);

    return { roomClosed: true, subTopicId };
  }

  // Room still has participants — just update the list
  await redis.hset(roomKey, 'participants', serialize(updatedParticipants));

  // Update participant count in PostgreSQL
  await pool.query(
    `UPDATE chat_rooms SET participant_count = $1 WHERE id = $2`,
    [updatedParticipants.length, roomId]
  );

  return { roomClosed: false, subTopicId };
}


/**
 * Gets all active rooms for a session (the user's open tabs).
 * Returns an array of room IDs from the user's tabs set in Redis.
 */
export async function getActiveRooms(sessionToken: SessionToken): Promise<string[]> {
  const tabsKey = REDIS_KEYS.tabs(sessionToken);
  const roomIds = await redis.smembers(tabsKey);
  return roomIds;
}

/**
 * Gets the public state of a room.
 *
 * SECURITY FILTERING:
 * - Returns ONLY alias numbers in participants (not session tokens)
 * - Does NOT expose founder tokens
 * - Does NOT expose the aliases Redis hash (token→alias mapping)
 * - A client receiving this data can see WHO is in the room by number only
 *
 * Returns null if room doesn't exist.
 */
export async function getRoomState(roomId: string): Promise<PublicRoomState | null> {
  const roomKey = REDIS_KEYS.room(roomId);

  // Get room fields from Redis
  const [participantsJson, systemPromptJson, status, createdAt, subTopicId] = await Promise.all([
    redis.hget(roomKey, 'participants'),
    redis.hget(roomKey, 'systemPrompt'),
    redis.hget(roomKey, 'status'),
    redis.hget(roomKey, 'createdAt'),
    redis.hget(roomKey, 'subTopicId'),
  ]);

  // Room doesn't exist
  if (!participantsJson || !systemPromptJson || !status || !createdAt || !subTopicId) {
    return null;
  }

  // SECURITY: Only return alias numbers, never tokens
  const participants: NumericAlias[] = deserialize<NumericAlias[]>(participantsJson);
  const systemPrompt: SystemPrompt = deserialize<SystemPrompt>(systemPromptJson);

  return {
    id: roomId,
    subTopicId,
    systemPrompt,
    participants,  // Only numbers [1, 3, 4] — no tokens
    status: status as 'active' | 'voting' | 'closing',
    createdAt,
    // NOTE: 'founders' field is intentionally NOT included
  };
}
