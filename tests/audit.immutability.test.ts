import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '../src/db/schema.ts';
import { appendAuditLog } from '../src/server/utils/audit.ts';

const hasDbEnv = Boolean(
  process.env.SQL_HOST &&
    process.env.SQL_DB_NAME &&
    process.env.SQL_ADMIN_USER &&
    process.env.SQL_ADMIN_PASSWORD
);

/**
 * Drizzle wraps driver errors, so the trigger message lives on the cause chain.
 */
async function expectDatabaseRejection(
  promise: Promise<unknown>,
  pattern: RegExp
): Promise<void> {
  try {
    await promise;
  } catch (error) {
    const messages: string[] = [];
    let current: unknown = error;
    while (current && messages.length < 5) {
      if (current instanceof Error) {
        messages.push(current.message);
      }
      current = (current as { cause?: unknown }).cause;
    }
    expect(messages.join(' | ')).toMatch(pattern);
    return;
  }
  throw new Error('Expected the database to reject this statement.');
}

function migrationSql(scope: string): string {
  return ['0000_perpetual_vengeance.sql', '0001_audit_logs_append_only.sql', '0002_password_reset_tokens.sql', '0003_pending_approval.sql']
    .map((file) => {
      const raw = fs.readFileSync(path.resolve(process.cwd(), 'drizzle', file), 'utf8');
      return raw
        .replaceAll('"public".', `"${scope}".`)
        .replaceAll('--> statement-breakpoint', '');
    })
    .join('\n');
}

describe.skipIf(!hasDbEnv)(
  'KARYASETU audit history is append-only at the database level',
  () => {
    const testSchema = `karyasetu_test_audit_${Date.now()}_${process.pid}`;
    let adminSetupPool: Pool;
    let testPool: Pool;
    let testDb: NodePgDatabase<typeof schema>;
    let userId: number;
    let otherUserId: number;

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
        await setupClient.query(migrationSql(testSchema));
      } finally {
        setupClient.release();
      }

      testPool = new Pool({
        host: process.env.SQL_HOST,
        user: process.env.SQL_ADMIN_USER,
        password: process.env.SQL_ADMIN_PASSWORD,
        database: process.env.SQL_DB_NAME,
        max: 4,
        connectionTimeoutMillis: 15000,
        options: `-c search_path=${testSchema}`,
      });
      testDb = drizzle(testPool, { schema });

      const [user] = await testDb
        .insert(schema.users)
        .values({
          email: 'audit.admin@example.com',
          fullName: 'Audit Admin',
          passwordHash: 'scrypt$N=16384,r=8,p=1$c2FsdA$aGFzaA',
          role: 'admin',
        })
        .returning();
      userId = user.id;

      const [otherUser] = await testDb
        .insert(schema.users)
        .values({
          email: 'audit.other@example.com',
          fullName: 'Other Admin',
          passwordHash: 'scrypt$N=16384,r=8,p=1$c2FsdA$aGFzaA',
          role: 'admin',
        })
        .returning();
      otherUserId = otherUser.id;

      await appendAuditLog(testDb, {
        actorUserId: userId,
        actorEmail: 'audit.admin@example.com',
        actorRole: 'admin',
        entityType: 'employee',
        entityId: 42,
        entityLabel: 'KS-9001 · Historic Person',
        action: 'create',
        changes: { department: 'Engineering' },
      });
    }, 60000);

    afterAll(async () => {
      await testPool?.end();
      if (adminSetupPool) {
        await adminSetupPool.query(`DROP SCHEMA IF EXISTS "${testSchema}" CASCADE`);
        await adminSetupPool.end();
      }
    }, 60000);

    it('accepts appends and keeps actor attribution immutable', async () => {
      const [row] = await testDb.select().from(schema.auditLogs);
      expect(row.actorEmail).toBe('audit.admin@example.com');

      await expectDatabaseRejection(
        testDb
          .update(schema.auditLogs)
          .set({ actorEmail: 'rewritten@example.com' })
          .where(eq(schema.auditLogs.id, row.id)),
        /cannot be modified/
      );

      await expectDatabaseRejection(
        testDb
          .update(schema.auditLogs)
          .set({ actorUserId: otherUserId })
          .where(eq(schema.auditLogs.id, row.id)),
        /actor attribution cannot be changed/
      );
    });

    it('rejects modification of the recorded change payload', async () => {
      const [row] = await testDb.select().from(schema.auditLogs);

      await expectDatabaseRejection(
        testDb
          .update(schema.auditLogs)
          .set({ changesJson: { department: 'Tampered' } })
          .where(eq(schema.auditLogs.id, row.id)),
        /cannot be modified/
      );
    });

    it('rejects deleting audit rows', async () => {
      const [row] = await testDb.select().from(schema.auditLogs);

      await expectDatabaseRejection(
        testDb.delete(schema.auditLogs).where(eq(schema.auditLogs.id, row.id)),
        /cannot be deleted/
      );
    });

    it('preserves history when the actor user is removed (FK set null only)', async () => {
      const before = await testDb.select().from(schema.auditLogs);
      expect(before).toHaveLength(1);

      await testDb.delete(schema.users).where(eq(schema.users.id, userId));

      const after = await testDb.select().from(schema.auditLogs);
      expect(after).toHaveLength(1);
      expect(after[0].actorUserId).toBeNull();
      expect(after[0].actorEmail).toBe('audit.admin@example.com');
      expect(after[0].actorRole).toBe('admin');
      expect(after[0].changesJson).toEqual({ department: 'Engineering' });
    });

    it('only permits clearing the actor link, never the recorded actor identity', async () => {
      const entry = await appendAuditLog(testDb, {
        actorUserId: otherUserId,
        actorEmail: 'audit.other@example.com',
        actorRole: 'admin',
        entityType: 'department',
        entityId: null,
        entityLabel: 'Engineering',
        action: 'update',
      });

      // The foreign-key action (ON DELETE SET NULL) and equivalent direct
      // statements may clear the link; the audit identity columns stay intact.
      const [updated] = await testDb
        .update(schema.auditLogs)
        .set({ actorUserId: null })
        .where(eq(schema.auditLogs.id, entry.id))
        .returning();

      expect(updated.actorUserId).toBeNull();
      expect(updated.actorEmail).toBe('audit.other@example.com');
      expect(updated.actorRole).toBe('admin');
    });

    it('still allows new audit entries after user removal', async () => {
      await appendAuditLog(testDb, {
        actorUserId: null,
        actorEmail: 'system@karyasetu.local',
        actorRole: 'system',
        entityType: 'department',
        entityId: null,
        entityLabel: 'Engineering',
        action: 'update',
      });

      const rows = await testDb.select().from(schema.auditLogs);
      expect(rows).toHaveLength(3);
    });
  }
);
