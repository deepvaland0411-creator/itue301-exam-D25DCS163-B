const NodeCache = require('node-cache');

const ttlSeconds = Number(process.env.CACHE_TTL_SECONDS) || 60;
const cache = new NodeCache({ stdTTL: ttlSeconds, checkperiod: 120 });

const perfStats = {
  hits: 0,
  misses: 0,
  totalHitTimeMs: 0,
  totalMissTimeMs: 0,
};

function recordCacheTiming(type, durationMs) {
  if (type === 'HIT') {
    perfStats.hits += 1;
    perfStats.totalHitTimeMs += durationMs;
  } else {
    perfStats.misses += 1;
    perfStats.totalMissTimeMs += durationMs;
  }
}

function getCacheMetrics() {
  const nodeStats = cache.getStats();
  const avgHitMs =
    perfStats.hits > 0
      ? Number((perfStats.totalHitTimeMs / perfStats.hits).toFixed(3))
      : 0;
  const avgMissMs =
    perfStats.misses > 0
      ? Number((perfStats.totalMissTimeMs / perfStats.misses).toFixed(3))
      : 0;

  return {
    ttlSeconds,
    keys: cache.keys(),
    hits: perfStats.hits,
    misses: perfStats.misses,
    avgHitTimeMs: avgHitMs,
    avgMissTimeMs: avgMissMs,
    nodeCacheInternalStats: nodeStats,
  };
}

function invalidateDoctorCache() {
  cache.del('doctors:all');
  const keys = cache.keys().filter((k) => k.startsWith('doctors:'));
  if (keys.length > 0) {
    cache.del(keys);
  }
}

function resetCacheMetrics() {
  perfStats.hits = 0;
  perfStats.misses = 0;
  perfStats.totalHitTimeMs = 0;
  perfStats.totalMissTimeMs = 0;
}

module.exports = {
  cache,
  recordCacheTiming,
  getCacheMetrics,
  invalidateDoctorCache,
  resetCacheMetrics,
};

