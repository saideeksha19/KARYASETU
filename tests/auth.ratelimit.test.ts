import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '../src/db/schema.ts';
import { createApiApp } from '../src/server/app.ts';
import {
  FailureRateLimiter,
  InMemoryRateLimitStore,
  createLoginRateLimiter,
  loginRateLimitKey,
  type FailureBucket,
  type RateLimitStore,
} from '../src/server/middleware/rateLimit.ts';
import { hashPassword } from '../src/server/utils/crypto.ts';

class AsyncTestStore implements RateLimitStore {
  private readonly buckets = new Map<string, FailureBucket>();
  calls = 0;

  async get(key: string): Promise<FailureBucket | undefined> {
    this.calls += 1;
    return this.buckets.get(key);
  }

  async set(key: string, bucket: FailureBucket): Promise<void> {
    this.calls += 1;
    this.buckets.set(key, bucket);
  }

  async delete(key: string): Promise<void> {
    this.calls += 1;
    this.buckets.delete(key);
  }

  get size(): number {
    return this.buckets.size;
  }
}

describe('KARYASETU sign-in failure rate limiter', () => {
  it('tracks failures per key and reports a retry window once the limit is reached', async () => {
    let now = 1_000_000;
    const limiter = new FailureRateLimiter({
      windowMs: 60_000,
      maxFailures: 3,
      now: () => now,
    });

    expect(await limiter.retryAfterSeconds('a')).toBeNull();
    for (let i = 0; i < 3; i += 1) {
      await limiter.recordFailure('a');
    }

    expect(await limiter.retryAfterSeconds('a')).toBe(60);
    expect(await limiter.retryAfterSeconds('b')).toBeNull();

    now += 30_500;
    expect(await limiter.retryAfterSeconds('a')).toBe(30);

    now += 30_000;
    expect(await limiter.retryAfterSeconds('a')).toBeNull();
  });

  it('resets a key after a successful sign-in', async () => {
    const limiter = createLoginRateLimiter({ maxFailures: 2 });

    await limiter.recordFailure('k');
    await limiter.recordFailure('k');
    expect(await limiter.retryAfterSeconds('k')).not.toBeNull();

    await limiter.reset('k');
    expect(await limiter.retryAfterSeconds('k')).toBeNull();
    expect(limiter.trackedKeys).toBe(0);
  });

  it('supports an asynchronous store adapter for shared deployments', async () => {
    const store = new AsyncTestStore();
    const limiter = createLoginRateLimiter({
      maxFailures: 2,
      store,
      now: () => 5_000_000,
    });

    await limiter.recordFailure('shared');
    await limiter.recordFailure('shared');
    expect(await limiter.retryAfterSeconds('shared')).toBe(900);
    expect(store.calls).toBeGreaterThan(0);
    expect(store.size).toBe(1);

    await limiter.reset('shared');
    expect(store.size).toBe(0);
  });

  it('exposes an in-memory store that prunes expired buckets', () => {
    const store = new InMemoryRateLimitStore();
    store.set('old', { failures: 2, resetAt: 1000 });
    store.set('new', { failures: 1, resetAt: 9000 });
    store.pruneExpired(2000);

    expect(store.size).toBe(1);
    expect(store.get('old')).toBeUndefined();
  });

  it('builds case-insensitive keys scoped to the client address', () => {
    expect(loginRateLimitKey('127.0.0.1', '  Admin@Example.com ')).toBe(
      '127.0.0.1|admin@example.com'
    );
    expect(loginRateLimitKey(undefined, null)).toBe('unknown|');
  });
});

const hasDbEnv = Boolean(
  process.env.SQL_HOST &&
    process.env.SQL_DB_NAME &&
    process.env.SQL_ADMIN_USER &&
    process.env.SQL_ADMIN_PASSWORD
);

describe.skipIf(!hasDbEnv)(
  'KARYASETU login endpoint brute-force protection',
  () => {
    const testSchema = `karyasetu_test_ratelimit_${Date.now()}_${process.pid}`;
    let adminSetupPool: Pool;
    let testPool: Pool;
    let testDb: NodePgDatabase<typeof schema>;
    let app: ReturnType<typeof createApiApp>;
    const email = 'rate.limit@example.com';
    const password = 'RateLimit#2026';

    beforeAll(async () => {
      adminSetupPool = new Pool({
        host: process.env.SQL_HOST,
        user: process.env.SQL_ADMIN_USER,
        password: process.env.SQL_ADMIN_PASSWORD,
        database: process.env.SQL_DB_NAME,
        max: 2,
        connectionTimeoutMillis: 15000,
      });
      await adminSetupPool.query(`CREATE SCHEMA "${testSchema}"`);

      const rawSql = ['0000_perpetual_vengeance.sql', '0001_audit_logs_append_only.sql', '0002_password_reset_tokens.sql', '0003_pending_approval.sql']
        .map((f) => fs.readFileSync(path.resolve(process.cwd(), 'drizzle', f), 'utf8'))
        .join('\n');
      const scopedSql = rawSql
        .replaceAll('"public".', `"${testSchema}".`)
        .replaceAll('--> statement-breakpoint', '');

      const setupClient = await adminSetupPool.connect();
      try {
        await setupClient.query(`SET search_path TO "${testSchema}"`);
        await setupClient.query(scopedSql);
      } finally {
        setupClient.release();
      }

      testPool = new Pool({
        host: process.env.SQL_HOST,
        user: process.env.SQL_ADMIN_USER,
        password: process.env.SQL_ADMIN_PASSWORD,
        database: process.env.SQL_DB_NAME,
        max: 6,
        connectionTimeoutMillis: 15000,
        options: `-c search_path=${testSchema}`,
      });
      testDb = drizzle(testPool, { schema });
      app = createApiApp({ database: testDb, pgPool: testPool });

      await testDb.insert(schema.users).values({
        email,
        fullName: 'Rate Limit Subject',
        passwordHash: await hashPassword(password),
        role: 'employee',
        isActive: true,
      });
    }, 60000);

    afterAll(async () => {
      await testPool?.end();
      if (adminSetupPool) {
        await adminSetupPool.query(`DROP SCHEMA IF EXISTS "${testSchema}" CASCADE`);
        await adminSetupPool.end();
      }
    }, 60000);

    it('returns 401 for the first ten failed attempts, then 429 with Retry-After', async () => {
      for (let attempt = 1; attempt <= 10; attempt += 1) {
        const response = await request(app)
          .post('/api/auth/login')
          .set('X-Requested-With', 'XMLHttpRequest')
          .send({ email, password: 'WrongPassword#2026' });

        expect(response.status).toBe(401);
        expect(response.body.error.code).toBe('UNAUTHORIZED');
      }

      const blocked = await request(app)
        .post('/api/auth/login')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ email, password: 'WrongPassword#2026' });

      expect(blocked.status).toBe(429);
      expect(blocked.body.error.code).toBe('RATE_LIMITED');
      expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);

      // A correct password is still rejected while the window is active.
      const correctButBlocked = await request(app)
        .post('/api/auth/login')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ email, password });
      expect(correctButBlocked.status).toBe(429);
    });

    it('does not rate limit unrelated accounts', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ email: 'someone.else@example.com', password: 'WrongPassword#2026' });

      expect(response.status).toBe(401);
    });
  }
);
