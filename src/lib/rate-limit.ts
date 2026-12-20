export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export interface RateLimiter {
  check(key: string, now?: number): RateLimitResult;
}

export const DEFAULT_MAX_BUCKETS = 5000;
export const DEFAULT_PRUNE_INTERVAL_MS = 60_000;

/**
 * 轻量内存滑动窗口按 IP 限流器：
 * 用于防止公网部署时被恶意刷 API 额度；定期清理过期记录并限制最大桶数防止内存无限增长。
 */
export function createRateLimiter(opts: {
  maxRequests: number;
  windowMs: number;
  maxBuckets?: number;
  pruneIntervalMs?: number;
}): RateLimiter {
  const maxRequests = Math.max(1, Math.floor(opts.maxRequests));
  const windowMs = Math.max(1000, Math.floor(opts.windowMs));
  const maxBuckets = Math.max(
    1,
    Math.floor(opts.maxBuckets ?? DEFAULT_MAX_BUCKETS),
  );
  const pruneIntervalMs = Math.max(
    1000,
    Math.floor(opts.pruneIntervalMs ?? DEFAULT_PRUNE_INTERVAL_MS),
  );
  const pruneThreshold = Math.min(500, maxBuckets);
  const buckets = new Map<string, number[]>();
  let lastPrunedAt = -Infinity;

  function pruneIfLarge(now: number) {
    if (buckets.size < pruneThreshold) return;
    if (now >= lastPrunedAt && now - lastPrunedAt < pruneIntervalMs) return;
    lastPrunedAt = now;
    for (const [k, timestamps] of buckets.entries()) {
      const active = timestamps.filter((t) => now - t < windowMs);
      if (active.length === 0) {
        buckets.delete(k);
      } else {
        buckets.set(k, active);
      }
    }
  }

  function evictIfFull() {
    while (buckets.size >= maxBuckets) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey === undefined) break;
      buckets.delete(oldestKey);
    }
  }

  return {
    check(key: string, now = Date.now()): RateLimitResult {
      pruneIfLarge(now);
      const existing = buckets.get(key);
      const active = existing
        ? existing.filter((ts) => now - ts < windowMs)
        : [];

      if (active.length >= maxRequests) {
        buckets.delete(key);
        buckets.set(key, active);
        const oldest = active[0];
        const retryAfterMs = Math.max(0, windowMs - (now - oldest));
        return {
          allowed: false,
          remaining: 0,
          retryAfterSec: Math.max(1, Math.ceil(retryAfterMs / 1000)),
        };
      }

      if (existing !== undefined) {
        buckets.delete(key);
      } else {
        evictIfFull();
      }
      active.push(now);
      buckets.set(key, active);
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - active.length),
        retryAfterSec: 0,
      };
    },
  };
}
