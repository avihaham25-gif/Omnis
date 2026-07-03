import Redis from 'ioredis';

/**
 * Redis client instance.
 * Configured via REDIS_URL or individual REDIS_* environment variables.
 * SECURITY: Never logs connection strings or credentials.
 */
function createRedisClient(): Redis {
  const options = {
    lazyConnect: true,
    maxRetriesPerRequest: 3,
    retryStrategy(times: number) {
      if (times > 3) return null; // Stop retrying after 3 attempts
      return Math.min(times * 200, 2000);
    },
  };

  if (process.env.REDIS_URL) {
    return new Redis(process.env.REDIS_URL, options);
  }
  return new Redis({
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD || undefined,
    ...options,
  });
}

const redis = createRedisClient();

redis.on('error', (err) => {
  // Log error type only — never log credentials or connection details
  console.error(`[Redis] Connection error: ${err.name}`);
});

export { redis };
