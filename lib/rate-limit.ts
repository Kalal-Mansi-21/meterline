export interface RateLimitConfig {
  /** Maximum number of allowed requests per window */
  limit: number;
  /** Window duration in milliseconds */
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  limit: number;
  resetAt: number;
  retryAfterSeconds: number;
  reason?: "ip_rate_limit" | "global_request_cap";
}

interface CounterBucket {
  count: number;
  resetAt: number;
}

const MAX_STORE_ENTRIES = 5_000;

declare global {
  var __meterlineRateLimitBuckets: Map<string, CounterBucket> | undefined;
}

function getBucketStore(): Map<string, CounterBucket> {
  if (!globalThis.__meterlineRateLimitBuckets) {
    globalThis.__meterlineRateLimitBuckets = new Map<string, CounterBucket>();
  }
  return globalThis.__meterlineRateLimitBuckets;
}

function pruneExpiredBuckets(store: Map<string, CounterBucket>, now: number) {
  if (store.size < MAX_STORE_ENTRIES) return;
  for (const [key, bucket] of store.entries()) {
    if (bucket.resetAt <= now) {
      store.delete(key);
    }
  }
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "local";
}

export function checkRateLimit(
  key: string,
  config: RateLimitConfig,
  now: number = Date.now(),
): RateLimitResult {
  const store = getBucketStore();
  pruneExpiredBuckets(store, now);

  const existing = store.get(key);
  if (!existing || existing.resetAt <= now) {
    const resetAt = now + config.windowMs;
    store.set(key, { count: 1, resetAt });
    return {
      allowed: true,
      remaining: Math.max(0, config.limit - 1),
      limit: config.limit,
      resetAt,
      retryAfterSeconds: Math.ceil(config.windowMs / 1000),
    };
  }

  if (existing.count >= config.limit) {
    return {
      allowed: false,
      remaining: 0,
      limit: config.limit,
      resetAt: existing.resetAt,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      reason: "ip_rate_limit",
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, config.limit - existing.count),
    limit: config.limit,
    resetAt: existing.resetAt,
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

export interface RouteGuardConfig {
  routeName: string;
  perIp: RateLimitConfig;
  globalCap: RateLimitConfig;
}

/**
 * Enforces both a per-IP sliding window limit and a global rolling request cap
 * to protect paid upstream APIs (LLM intake, email delivery, storage).
 */
export function enforceRouteLimits(
  request: Request,
  config: RouteGuardConfig,
  now: number = Date.now(),
): RateLimitResult {
  const ip = getClientIp(request);

  const globalResult = checkRateLimit(
    `global:${config.routeName}`,
    config.globalCap,
    now,
  );
  if (!globalResult.allowed) {
    return {
      ...globalResult,
      reason: "global_request_cap",
    };
  }

  const ipResult = checkRateLimit(
    `ip:${config.routeName}:${ip}`,
    config.perIp,
    now,
  );
  if (!ipResult.allowed) {
    return {
      ...ipResult,
      reason: "ip_rate_limit",
    };
  }

  return ipResult;
}

export function resetRateLimiterForTests(): void {
  getBucketStore().clear();
}

