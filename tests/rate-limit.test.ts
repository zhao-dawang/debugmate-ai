import { describe, expect, it } from "vitest";
import { createRateLimiter } from "@/lib/rate-limit";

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
});
