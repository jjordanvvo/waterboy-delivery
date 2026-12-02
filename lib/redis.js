/* lib/redis.js: one shared, lazy ioredis client.
   getRedis() returns null when no Redis URL is configured, so callers can
   fail open / skip. Never throws. */
const Redis = require('ioredis');

const redisUrl = () => process.env.REDIS_URL || process.env.KV_URL || process.env.UPSTASH_REDIS_URL || '';
let _redis = null;

function getRedis() {
  const url = redisUrl();
  if (!url) return null;
  if (_redis) return _redis;
  _redis = new Redis(url, { maxRetriesPerRequest: 2, connectTimeout: 8000, lazyConnect: false });
  _redis.on('error', () => {}); // callers handle failures per command
  return _redis;
}

function hasRedis() { return !!redisUrl(); }

module.exports = { getRedis, hasRedis };
