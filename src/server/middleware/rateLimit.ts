/**
 * Dependency-free failure rate limiting with a replaceable store.
 *
 * The default store is per-process memory. `RateLimitStore` is the integration
 * boundary for a shared store (Redis, Memcached, a database table): implement
 * `get`/`set`/`delete` against that store and pass it to `createApiApp`.
 * A shared adapter must make each operation atomic (for example Redis
 * `INCR` + `PEXPIRE` in a Lua script) so concurrent instances cannot race.
 */

export interface FailureBucket {
  failures: number;
  resetAt: number;
}

/**
 * Store contract. Implementations may be asynchronous; every method must be
 * safe to call concurrently from multiple requests.
 */
export interface RateLimitStore {
  get(key: string): FailureBucket | undefined | Promise<FailureBucket | undefined>;
  set(key: string, bucket: FailureBucket): void | Promise<void>;
  delete(key: string): void | Promise<void>;
  /** Optional diagnostics; used by tests and logging only. */
  readonly size?: number;
  /** Optional periodic pruning hook for stores that need it. */
  pruneExpired?(now: number): void | Promise<void>;
}

const MAX_TRACKED_KEYS = 10_000;

export class InMemoryRateLimitStore implements RateLimitStore {
  private readonly buckets = new Map<string, FailureBucket>();

  get(key: string): FailureBucket | undefined {
    return this.buckets.get(key);
  }

  set(key: string, bucket: FailureBucket): void {
    if (this.buckets.size >= MAX_TRACKED_KEYS) {
      this.pruneExpired(Date.now());
    }
    this.buckets.set(key, bucket);
  }

  delete(key: string): void {
    this.buckets.delete(key);
  }

  pruneExpired(now: number): void {
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) {
        this.buckets.delete(key);
      }
    }
  }

  get size(): number {
    return this.buckets.size;
  }
}

export interface RateLimitOptions {
  windowMs: number;
  maxFailures: number;
  now?: () => number;
  store?: RateLimitStore;
}

export class FailureRateLimiter {
  private readonly windowMs: number;
  private readonly maxFailures: number;
  private readonly now: () => number;
  private readonly store: RateLimitStore;

  constructor(options: RateLimitOptions) {
    this.windowMs = options.windowMs;
    this.maxFailures = options.maxFailures;
    this.now = options.now ?? (() => Date.now());
    this.store = options.store ?? new InMemoryRateLimitStore();
  }

  /** Returns the number of seconds to wait, or null when the key may proceed. */
  async retryAfterSeconds(key: string): Promise<number | null> {
    const bucket = await this.store.get(key);
    if (!bucket) {
      return null;
    }

    const remainingMs = bucket.resetAt - this.now();
    if (remainingMs <= 0) {
      await this.store.delete(key);
      return null;
    }

    if (bucket.failures < this.maxFailures) {
      return null;
    }

    return Math.max(1, Math.ceil(remainingMs / 1000));
  }

  async recordFailure(key: string): Promise<void> {
    const currentTime = this.now();
    const existing = await this.store.get(key);

    if (!existing || existing.resetAt <= currentTime) {
      await this.store.set(key, {
        failures: 1,
        resetAt: currentTime + this.windowMs,
      });
      return;
    }

    await this.store.set(key, {
      failures: existing.failures + 1,
      resetAt: existing.resetAt,
    });
  }

  async reset(key: string): Promise<void> {
    await this.store.delete(key);
  }

  async clear(): Promise<void> {
    if (this.store.pruneExpired) {
      await this.store.pruneExpired(this.now());
    }
  }

  get trackedKeys(): number {
    return this.store.size ?? 0;
  }
}

export const LOGIN_RATE_LIMIT = {
  windowMs: 15 * 60 * 1000,
  maxFailures: 10,
} as const;

export function createLoginRateLimiter(
  options: Partial<RateLimitOptions> = {}
): FailureRateLimiter {
  return new FailureRateLimiter({
    windowMs: LOGIN_RATE_LIMIT.windowMs,
    maxFailures: LOGIN_RATE_LIMIT.maxFailures,
    ...options,
  });
}

export function loginRateLimitKey(
  ip: string | undefined,
  email: unknown
): string {
  const normalizedEmail =
    typeof email === 'string' ? email.trim().toLowerCase() : '';
  return `${ip ?? 'unknown'}|${normalizedEmail}`;
}
