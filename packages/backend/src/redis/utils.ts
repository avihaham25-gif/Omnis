import { redis } from './client.js';
import { REDIS_KEYS } from './keys.js';

/**
 * Serialize a value to a JSON string for Redis storage.
 */
export function serialize<T>(data: T): string {
  return JSON.stringify(data);
}

/**
 * Deserialize a JSON string from Redis back to a typed value.
 */
export function deserialize<T>(json: string): T {
  return JSON.parse(json) as T;
}

/**
 * Delete ALL ephemeral data associated with a room.
 * CRITICAL for anonymity — when a room closes, all conversation data is permanently destroyed.
 *
 * Deletes:
 * - room:{roomId} (room state hash)
 * - messages:{roomId} (all messages list)
 * - aliases:{roomId} (alias mappings hash)
 * - Removes the roomId from all participants' tabs sets
 */
export async function cleanupRoomData(roomId: string): Promise<void> {
  const roomKey = REDIS_KEYS.room(roomId);
  const messagesKey = REDIS_KEYS.messages(roomId);
  const aliasesKey = REDIS_KEYS.aliases(roomId);

  // Get all participants' session tokens from alias mapping before deleting
  const aliasEntries = await redis.hkeys(aliasesKey);

  // Remove roomId from each participant's active tabs
  const tabsRemovalPromises = aliasEntries.map((sessionToken) =>
    redis.srem(REDIS_KEYS.tabs(sessionToken), roomId)
  );
  await Promise.all(tabsRemovalPromises);

  // Delete all room-related keys atomically via pipeline
  const pipeline = redis.pipeline();
  pipeline.del(roomKey);
  pipeline.del(messagesKey);
  pipeline.del(aliasesKey);
  await pipeline.exec();
}
