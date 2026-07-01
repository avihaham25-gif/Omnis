/**
 * Redis key pattern builders.
 * All ephemeral data follows strict naming conventions for easy identification and cleanup.
 */
export const REDIS_KEYS = {
  session: (token: string) => `session:${token}`,
  room: (roomId: string) => `room:${roomId}`,
  tabs: (sessionToken: string) => `tabs:${sessionToken}`,
  aliases: (roomId: string) => `aliases:${roomId}`,
  messages: (roomId: string) => `messages:${roomId}`,
  vote: (voteId: string) => `vote:${voteId}`,
  heatmap: (subTopicId: string) => `heatmap:${subTopicId}`,
} as const;

/**
 * TTL constants in seconds.
 * A value of 0 means no TTL — data is explicitly deleted (e.g., on room close).
 */
export const REDIS_TTL = {
  /** Session auto-expires after 24 hours */
  SESSION: 24 * 60 * 60,
  /** Votes auto-expire after 5 minutes */
  VOTE: 5 * 60,
  /** Messages have no TTL — explicitly deleted on room close */
  ROOM_MESSAGES: 0,
  /** Room state has no TTL — explicitly deleted on room close */
  ROOM_STATE: 0,
} as const;
