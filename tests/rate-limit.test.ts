import { describe, expect, it } from "vitest";
import {
  createRateLimiter,
  DEFAULT_MAX_BUCKETS,
  DEFAULT_PRUNE_INTERVAL_MS,
} from "@/lib/rate-limit";

describe("createRateLimiter", () => {
  it("allows up to maxRequests within windowMs, blocks next with retryAfterSec, and resets after window", () => {
    const limiter = createRateLimiter({ maxRequests: 2, windowMs: 60_000 });
    const t0 = 1_000_000;

    const r1 = limiter.check("1.2.3.4", t0);
    expect(r1).toEqual({ allowed: true, remaining: 1, retryAfterSec: 0 });

    const r2 = limiter.check("1.2.3.4", t0 + 10_000);
    expect(r2).toEqual({ allowed: true, remaining: 0, retryAfterSec: 0 });

    const r3 = limiter.check("1.2.3.4", t0 + 20_000);
    expect(r3.allowed).toBe(false);
    expect(r3.remaining).toBe(0);
    expect(r3.retryAfterSec).toBe(40);

    // Different IP is unaffected
    const other = limiter.check("5.6.7.8", t0 + 20_000);
    expect(other.allowed).toBe(true);

    // After window passes from first request, allowed again
    const r4 = limiter.check("1.2.3.4", t0 + 60_001);
    expect(r4).toEqual({ allowed: true, remaining: 0, retryAfterSec: 0 });
  });

  it("enforces maxBuckets capacity by evicting the oldest key and throttles pruning", () => {
    expect(DEFAULT_MAX_BUCKETS).toBe(5000);
    expect(DEFAULT_PRUNE_INTERVAL_MS).toBe(60_000);

    const limiter = createRateLimiter({
      maxRequests: 1,
      windowMs: 60_000,
      maxBuckets: 2,
      pruneIntervalMs: 60_000,
    });
    const t0 = 2_000_000;

    expect(limiter.check("ip-1", t0).allowed).toBe(true);
    expect(limiter.check("ip-2", t0 + 100).allowed).toBe(true);
    // Still within window: ip-2 is rate-limited, and checking it refreshes recency
    expect(limiter.check("ip-2", t0 + 200).allowed).toBe(false);
    // Inserting ip-3 exceeds maxBuckets=2 and evicts oldest key ip-1
    expect(limiter.check("ip-3", t0 + 300).allowed).toBe(true);

    // ip-2 and ip-3 stay tracked; ip-1 was evicted so it gets a fresh bucket
    expect(limiter.check("ip-2", t0 + 400).allowed).toBe(false);
    expect(limiter.check("ip-3", t0 + 450).allowed).toBe(false);
    expect(limiter.check("ip-1", t0 + 500).allowed).toBe(true);

    // After pruneIntervalMs + windowMs elapse, expired entries are pruned and all keys allowed
    expect(limiter.check("ip-2", t0 + 120_000).allowed).toBe(true);
    expect(limiter.check("ip-3", t0 + 120_001).allowed).toBe(true);
  });
});
