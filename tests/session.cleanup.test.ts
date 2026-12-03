import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '../src/db/schema.ts';
import { cleanupStaleSessions } from '../src/server/services/authService.ts';
import { generateSessionToken, hashSessionToken } from '../src/server/utils/crypto.ts';

const hasDbEnv = Boolean(
  process.env.SQL_HOST &&
    process.env.SQL_DB_NAME &&
    process.env.SQL_ADMIN_USER &&
    process.env.SQL_ADMIN_PASSWORD
);

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

function daysAhead(days: number): Date {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

describe.skipIf(!hasDbEnv)(
  'KARYASETU Step 11C: session lifecycle cleanup',
  () => {
    const testSchema = `karyasetu_test_sessions_${Date.now()}_${process.pid}`;
    let adminSetupPool: Pool;
    let testPool: Pool;
    let testDb: NodePgDatabase<typeof schema>;
    let userId: number;

    async function insertSession(overrides: {
      expiresAt: Date;
      revokedAt?: Date | null;
    }): Promise<number> {
      const [row] = await testDb
        .insert(schema.userSessions)
        .values({
          userId,
          tokenHash: hashSessionToken(generateSessionToken()),
          expiresAt: overrides.expiresAt,
          revokedAt: overrides.revokedAt ?? null,
        })
        .returning({ id: schema.userSessions.id });
      return row.id;
    }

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

      const setupClient = await adminSetupPool.connect();
      try {
        await setupClient.query(`SET search_path TO "${testSchema}"`);
        await setupClient.query(
          ['0000_perpetual_vengeance.sql', '0001_audit_logs_append_only.sql', '0002_password_reset_tokens.sql', '0003_pending_approval.sql']
            .map((f) => fs.readFileSync(path.resolve(process.cwd(), 'drizzle', f), 'utf8'))
            .join('\n')
            .replaceAll('"public".', `"${testSchema}".`)
            .replaceAll('--> statement-breakpoint', '')
        );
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

      const [user] = await testDb
        .insert(schema.users)
        .values({
          email: 'session.subject@example.com',
          fullName: 'Session Subject',
          passwordHash: 'scrypt$N=16384,r=8,p=1$c2FsdA$aGFzaA',
          role: 'employee',
        })
        .returning();
      userId = user.id;
    }, 60000);

    afterAll(async () => {
      await testPool?.end();
      if (adminSetupPool) {
        await adminSetupPool.query(`DROP SCHEMA IF EXISTS "${testSchema}" CASCADE`);
        await adminSetupPool.end();
      }
    }, 60000);

    it('removes only long-expired and long-revoked sessions, never active ones', async () => {
      const activeId = await insertSession({ expiresAt: daysAhead(1) });
      const longExpiredId = await insertSession({ expiresAt: daysAgo(30) });
      const recentExpiredId = await insertSession({ expiresAt: daysAgo(1) });
      const longRevokedId = await insertSession({
        expiresAt: daysAhead(1),
        revokedAt: daysAgo(30),
      });
      const recentRevokedId = await insertSession({
        expiresAt: daysAhead(1),
        revokedAt: daysAgo(1),
      });

      const first = await cleanupStaleSessions(testDb, { graceDays: 7 });
      expect(first.deleted).toBe(2);

      const remaining = await testDb
        .select({ id: schema.userSessions.id })
        .from(schema.userSessions);
      const remainingIds = remaining.map((row) => row.id).sort();

      expect(remainingIds).toEqual(
        [activeId, recentExpiredId, recentRevokedId].sort()
      );
      expect(remainingIds).not.toContain(longExpiredId);
      expect(remainingIds).not.toContain(longRevokedId);
    });

    it('is idempotent and concurrency-safe', async () => {
      await testDb.delete(schema.userSessions);
      const activeIds: number[] = [];
      for (let i = 0; i < 5; i += 1) {
        activeIds.push(await insertSession({ expiresAt: daysAhead(2) }));
      }
      for (let i = 0; i < 10; i += 1) {
        await insertSession({ expiresAt: daysAgo(20) });
      }

      const results = await Promise.all([
        cleanupStaleSessions(testDb, { graceDays: 7 }),
        cleanupStaleSessions(testDb, { graceDays: 7 }),
        cleanupStaleSessions(testDb, { graceDays: 7 }),
      ]);

      expect(results.reduce((sum, result) => sum + result.deleted, 0)).toBe(10);

      const remaining = await testDb
        .select({ id: schema.userSessions.id })
        .from(schema.userSessions);
      expect(remaining.map((row) => row.id).sort()).toEqual(activeIds.sort());
    });

    it('clamps negative retention windows instead of deleting active sessions', async () => {
      await testDb.delete(schema.userSessions);
      const activeId = await insertSession({ expiresAt: daysAhead(1) });
      const expiredId = await insertSession({ expiresAt: daysAgo(1) });

      const result = await cleanupStaleSessions(testDb, { graceDays: -30 });
      expect(result.deleted).toBe(1);

      const remaining = await testDb
        .select({ id: schema.userSessions.id })
        .from(schema.userSessions);
      expect(remaining.map((row) => row.id)).toEqual([activeId]);
      expect(remaining.map((row) => row.id)).not.toContain(expiredId);
    });

    it('does not touch a freshly logged-in session', async () => {
      const [fresh] = await testDb
        .insert(schema.userSessions)
        .values({
          userId,
          tokenHash: hashSessionToken(generateSessionToken()),
          expiresAt: daysAhead(1),
        })
        .returning();

      await cleanupStaleSessions(testDb, { graceDays: 0 });

      const [stillThere] = await testDb
        .select()
        .from(schema.userSessions)
        .where(eq(schema.userSessions.id, fresh.id));
      expect(stillThere).toBeDefined();
      expect(stillThere.revokedAt).toBeNull();
    });
  }
);
