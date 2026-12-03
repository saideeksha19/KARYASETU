import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { eq } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '../src/db/schema.ts';
import { createApiApp } from '../src/server/app.ts';
import {
  createAuthMiddleware,
  enforceWorkloadCheckinPrivacy,
} from '../src/server/middleware/auth.ts';
import { sanitizeAuditChanges } from '../src/server/utils/audit.ts';
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from '../src/server/utils/crypto.ts';

const hasDbEnv = Boolean(
  process.env.SQL_HOST &&
    process.env.SQL_DB_NAME &&
    process.env.SQL_ADMIN_USER &&
    process.env.SQL_ADMIN_PASSWORD
);

describe('KARYASETU Step 4: Cryptographic & Audit Unit Security', () => {
  it('1. hashes passwords with unique scrypt salts and verifies valid passwords', async () => {
    const plain = 'KaryaSetu#2026Strong!';
    const hashA = await hashPassword(plain);
    const hashB = await hashPassword(plain);

    expect(hashA).toMatch(/^scrypt\$N=16384,r=8,p=1\$[^$]+\$[^$]+$/);
    expect(hashA).not.toBe(hashB);
    expect(hashA).not.toContain(plain);

    await expect(verifyPassword(plain, hashA)).resolves.toBe(true);
    await expect(verifyPassword(plain, hashB)).resolves.toBe(true);
  });

  it('2. rejects incorrect passwords and malformed stored hashes', async () => {
    const hash = await hashPassword('CorrectPass#2026');
    await expect(verifyPassword('WrongPass#2026', hash)).resolves.toBe(false);
    await expect(verifyPassword('', hash)).resolves.toBe(false);
    await expect(verifyPassword('CorrectPass#2026', 'invalid$hash')).resolves.toBe(false);
    await expect(
      verifyPassword('CorrectPass#2026', 'sha256$1234$abcd')
    ).resolves.toBe(false);
  });

  it('14a. redacts sensitive keys in audit payloads and hashes session tokens with SHA-256', () => {
    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    expect(tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(tokenHash).not.toBe(rawToken);

    const sanitized = sanitizeAuditChanges({
      email: 'admin@example.com',
      password: 'SecretPassword123!',
      token: rawToken,
      nested: {
        sessionToken: 'abc',
        energyLevel: 2,
        privateNote: 'Confidential workload note',
        safeField: 'kept',
      },
    }) as Record<string, unknown>;

    expect(sanitized.email).toBe('admin@example.com');
    expect(sanitized.password).toBe('[REDACTED]');
    expect(sanitized.token).toBe('[REDACTED]');
    expect((sanitized.nested as Record<string, unknown>).sessionToken).toBe('[REDACTED]');
    expect((sanitized.nested as Record<string, unknown>).energyLevel).toBe('[REDACTED]');
    expect((sanitized.nested as Record<string, unknown>).privateNote).toBe('[REDACTED]');
    expect((sanitized.nested as Record<string, unknown>).safeField).toBe('kept');
  });

  it('11b. enforces aggregate-only workload privacy even against admins and managers', () => {
    const privateCheckin = {
      id: 1,
      employeeId: 10,
      energyLevel: 2,
      note: 'Prefer not to share individually',
      privacyLevel: 'aggregate_only' as const,
    };

    const forAdmin = enforceWorkloadCheckinPrivacy(privateCheckin, {
      employeeId: 99,
    });
    expect(forAdmin.energyLevel).toBeNull();
    expect(forAdmin.note).toBeNull();
    expect(forAdmin.privacyRedacted).toBe(true);

    const forOwner = enforceWorkloadCheckinPrivacy(privateCheckin, {
      employeeId: 10,
    });
    expect(forOwner.energyLevel).toBe(2);
    expect(forOwner.note).toBe('Prefer not to share individually');
    expect(forOwner.privacyRedacted).toBe(false);
  });
});

describe.skipIf(!hasDbEnv)(
  'KARYASETU Step 4: Isolated PostgreSQL Auth, Session, RBAC & Bootstrap Integration',
  () => {
    const testSchema = `karyasetu_test_${Date.now()}_${process.pid}`;
    let adminSetupPool: Pool;
    let testPool: Pool;
    let testDb: NodePgDatabase<typeof schema>;
    let app: express.Express;

    let engDeptId: number;
    let hrsDeptId: number;
    let engEmpId: number;
    let hrsEmpId: number;
    let adminCookie: string;
    let managerCookie: string;
    let employeeCookie: string;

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

      // Apply the exact Drizzle migration SQL inside the isolated test schema
      const migrationFiles = ['0000_perpetual_vengeance.sql', '0001_audit_logs_append_only.sql', '0002_password_reset_tokens.sql', '0003_pending_approval.sql'];
      const rawSql = migrationFiles
        .map((f) => fs.readFileSync(path.resolve(process.cwd(), 'drizzle', f), 'utf8')).join('\n');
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

      // Seed minimal isolated test records (departments & employees)
      const [engDept, hrsDept] = await testDb
        .insert(schema.departments)
        .values([
          { name: 'Test Engineering', code: 'TENG', description: 'Test dept' },
          { name: 'Test HR', code: 'THRS', description: 'Test HR dept' },
        ])
        .returning();
      engDeptId = engDept.id;
      hrsDeptId = hrsDept.id;

      const [engEmp, hrsEmp] = await testDb
        .insert(schema.employees)
        .values([
          {
            employeeCode: 'KS-T01',
            fullName: 'Test Manager Employee',
            email: 't.manager@example.com',
            departmentId: engDeptId,
            designation: 'Engineering Manager',
            joiningDate: '2024-01-10',
            employmentStatus: 'active',
            weeklyCapacityHours: 40,
          },
          {
            employeeCode: 'KS-T02',
            fullName: 'Test Individual Employee',
            email: 't.employee@example.com',
            departmentId: hrsDeptId,
            designation: 'HR Specialist',
            joiningDate: '2024-03-15',
            employmentStatus: 'active',
            weeklyCapacityHours: 40,
          },
        ])
        .returning();
      engEmpId = engEmp.id;
      hrsEmpId = hrsEmp.id;

      // Seed manager and employee test accounts for RBAC verification
      const managerPassHash = await hashPassword('ManagerPass#2026');
      const empPassHash = await hashPassword('EmployeePass#2026');
      await testDb.insert(schema.users).values([
        {
          email: 't.manager@example.com',
          fullName: 'Test Manager',
          passwordHash: managerPassHash,
          role: 'manager',
          employeeId: engEmpId,
          isActive: true,
        },
        {
          email: 't.employee@example.com',
          fullName: 'Test Employee',
          passwordHash: empPassHash,
          role: 'employee',
          employeeId: hrsEmpId,
          isActive: true,
        },
      ]);

      const {
        requireAuth,
        requireRole,
        requireEmployeeOwnershipOrRole,
        requireManagerScope,
      } = createAuthMiddleware(testDb);

      app = createApiApp({
        database: testDb,
        pgPool: testPool,
        mountExtraApiRoutes: (expressApp) => {
          expressApp.get(
            '/api/test-rbac/admin-only',
            requireAuth,
            requireRole('admin'),
            (_req, res) => res.json({ scope: 'admin' })
          );

          expressApp.get(
            '/api/test-rbac/employees/:id/private',
            requireAuth,
            requireEmployeeOwnershipOrRole('id', 'admin'),
            (req, res) => res.json({ employeeId: Number(req.params.id) })
          );

          expressApp.get(
            '/api/test-rbac/departments/:deptId/manage',
            requireAuth,
            requireManagerScope((req) => Number(req.params.deptId)),
            (req, res) => res.json({ deptId: Number(req.params.deptId) })
          );
        },
      });
    });

    afterAll(async () => {
      if (testPool) {
        await testPool.end();
      }
      if (adminSetupPool) {
        await adminSetupPool.query(`DROP SCHEMA IF EXISTS "${testSchema}" CASCADE`);
        await adminSetupPool.end();
      }
    });

    it('15. health and readiness endpoints return accurate status and handle DB unavailability safely', async () => {
      const healthRes = await request(app).get('/api/health');
      expect(healthRes.status).toBe(200);
      expect(healthRes.body.status).toBe('ok');
      expect(healthRes.body.service).toBe('KARYASETU');

      const readyRes = await request(app).get('/api/ready');
      expect(readyRes.status).toBe(200);
      expect(readyRes.body).toEqual({
        status: 'ready',
        service: 'KARYASETU',
        database: 'connected',
      });

      const failingApp = createApiApp({
        database: testDb,
        pgPool: {
          query: async () => {
            throw new Error('ECONNREFUSED postgres://secret:pass@host/db');
          },
        },
      });
      const failedReady = await request(failingApp).get('/api/ready');
      expect(failedReady.status).toBe(503);
      expect(failedReady.body).toEqual({
        status: 'not_ready',
        service: 'KARYASETU',
        database: 'unavailable',
      });
      expect(JSON.stringify(failedReady.body)).not.toContain('secret');
    });

    it('6 & 8. handles concurrent first-admin bootstrap atomically without race conditions', async () => {
      const statusBefore = await request(app).get('/api/auth/status');
      expect(statusBefore.status).toBe(200);
      expect(statusBefore.body).toEqual({
        bootstrapRequired: true,
        adminInitialized: false,
        demoMode: false,
      });

      const payloads = [
        {
          fullName: 'Primary Admin One',
          email: 'admin1@example.com',
          password: 'AdminStrong#2026!',
        },
        {
          fullName: 'Primary Admin Two',
          email: 'admin2@example.com',
          password: 'AdminStrong#2026!',
        },
        {
          fullName: 'Primary Admin Three',
          email: 'admin3@example.com',
          password: 'AdminStrong#2026!',
        },
        {
          fullName: 'Primary Admin Four',
          email: 'admin4@example.com',
          password: 'AdminStrong#2026!',
        },
      ];

      const responses = await Promise.all(
        payloads.map((p) => request(app).post('/api/auth/bootstrap').send(p))
      );

      const successes = responses.filter((r) => r.status === 201);
      const rejections = responses.filter((r) => r.status === 403);
      expect(successes).toHaveLength(1);
      expect(rejections).toHaveLength(3);

      const winner = successes[0];
      expect(winner.body.authenticated).toBe(true);
      expect(winner.body.user.role).toBe('admin');
      expect(winner.body.user.passwordHash).toBeUndefined();
      expect(winner.headers['set-cookie']).toBeDefined();
      adminCookie = winner.headers['set-cookie'][0].split(';')[0];

      const adminsInDb = await testDb
        .select()
        .from(schema.users)
        .where(eq(schema.users.role, 'admin'));
      expect(adminsInDb).toHaveLength(1);
    });

    it('7. permanently rejects subsequent bootstrap attempts after an administrator exists', async () => {
      const statusAfter = await request(app).get('/api/auth/status');
      expect(statusAfter.status).toBe(200);
      expect(statusAfter.body).toEqual({
        bootstrapRequired: false,
        adminInitialized: true,
        demoMode: false,
      });

      const retryRes = await request(app).post('/api/auth/bootstrap').send({
        fullName: 'Rogue Admin',
        email: 'rogue@example.com',
        password: 'RoguePassword#2026!',
      });
      expect(retryRes.status).toBe(403);
    });

    it('13. rejects invalid Zod inputs, malformed JSON, and unknown API routes safely', async () => {
      const badLogin = await request(app).post('/api/auth/login').send({
        email: 'not-an-email',
        password: '',
      });
      expect(badLogin.status).toBe(400);
      expect(badLogin.body.error.code).toBe('VALIDATION_ERROR');

      const badJson = await request(app)
        .post('/api/auth/login')
        .set('Content-Type', 'application/json')
        .send('{"email":');
      expect(badJson.status).toBe(400);
      expect(badJson.body.error.code).toBe('INVALID_JSON');

      const unknownRoute = await request(app).get('/api/does-not-exist');
      expect(unknownRoute.status).toBe(404);
      expect(unknownRoute.body.error.code).toBe('NOT_FOUND');
    });

    it('9. rejects unauthenticated requests to protected endpoints', async () => {
      const meRes = await request(app).get('/api/auth/me');
      expect(meRes.status).toBe(401);

      const rbacRes = await request(app).get('/api/test-rbac/admin-only');
      expect(rbacRes.status).toBe(401);
    });

    it('2b & 3. rejects wrong login password and stores only SHA-256 session hash on valid login', async () => {
      const wrongLogin = await request(app).post('/api/auth/login').send({
        email: 't.manager@example.com',
        password: 'WrongPassword#2026',
      });
      expect(wrongLogin.status).toBe(401);

      const managerLogin = await request(app).post('/api/auth/login').send({
        email: 't.manager@example.com',
        password: 'ManagerPass#2026',
      });
      expect(managerLogin.status).toBe(200);
      expect(managerLogin.body.user.role).toBe('manager');
      expect(managerLogin.body.user.passwordHash).toBeUndefined();
      managerCookie = managerLogin.headers['set-cookie'][0].split(';')[0];

      const empLogin = await request(app).post('/api/auth/login').send({
        email: 't.employee@example.com',
        password: 'EmployeePass#2026',
      });
      expect(empLogin.status).toBe(200);
      employeeCookie = empLogin.headers['set-cookie'][0].split(';')[0];

      const rawCookieValue = decodeURIComponent(managerCookie.split('=')[1]);
      const expectedHash = hashSessionToken(rawCookieValue);
      const sessions = await testDb
        .select()
        .from(schema.userSessions)
        .where(eq(schema.userSessions.tokenHash, expectedHash));
      expect(sessions).toHaveLength(1);
      expect(sessions[0].tokenHash).not.toBe(rawCookieValue);
    });

    it('10 & 11. enforces RBAC roles, manager department scope, and employee ownership', async () => {
      // Admin can access admin-only
      const adminOk = await request(app)
        .get('/api/test-rbac/admin-only')
        .set('Cookie', adminCookie);
      expect(adminOk.status).toBe(200);

      // Manager & Employee blocked from admin-only
      const mgrBlocked = await request(app)
        .get('/api/test-rbac/admin-only')
        .set('Cookie', managerCookie);
      expect(mgrBlocked.status).toBe(403);

      const empBlocked = await request(app)
        .get('/api/test-rbac/admin-only')
        .set('Cookie', employeeCookie);
      expect(empBlocked.status).toBe(403);

      // Manager scope: allowed for ENG, denied for HRS
      const mgrOwnDept = await request(app)
        .get(`/api/test-rbac/departments/${engDeptId}/manage`)
        .set('Cookie', managerCookie);
      expect(mgrOwnDept.status).toBe(200);

      const mgrOtherDept = await request(app)
        .get(`/api/test-rbac/departments/${hrsDeptId}/manage`)
        .set('Cookie', managerCookie);
      expect(mgrOtherDept.status).toBe(403);

      // Employee ownership: allowed for own employee ID, denied for another employee ID
      const empOwn = await request(app)
        .get(`/api/test-rbac/employees/${hrsEmpId}/private`)
        .set('Cookie', employeeCookie);
      expect(empOwn.status).toBe(200);

      const empOther = await request(app)
        .get(`/api/test-rbac/employees/${engEmpId}/private`)
        .set('Cookie', employeeCookie);
      expect(empOther.status).toBe(403);
    });

    it('4. rejects expired sessions', async () => {
      const rawCookieValue = decodeURIComponent(employeeCookie.split('=')[1]);
      const tokenHash = hashSessionToken(rawCookieValue);

      await testDb
        .update(schema.userSessions)
        .set({ expiresAt: new Date(Date.now() - 60_000) })
        .where(eq(schema.userSessions.tokenHash, tokenHash));

      const meRes = await request(app)
        .get('/api/auth/me')
        .set('Cookie', employeeCookie);
      expect(meRes.status).toBe(401);
    });

    it('5 & 12. enforces CSRF origin checks, revokes sessions on logout, and rejects reused session cookies', async () => {
      // Cross-origin CSRF check
      const csrfFail = await request(app)
        .post('/api/auth/logout')
        .set('Cookie', managerCookie)
        .set('Origin', 'https://evil.example.com');
      expect(csrfFail.status).toBe(403);

      // Missing Origin and X-Requested-With on cookie-authenticated mutation
      const missingCsrfHeader = await request(app)
        .post('/api/auth/logout')
        .set('Cookie', managerCookie);
      expect(missingCsrfHeader.status).toBe(403);

      // Valid logout with X-Requested-With
      const logoutRes = await request(app)
        .post('/api/auth/logout')
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest');
      expect(logoutRes.status).toBe(200);
      expect(logoutRes.body.authenticated).toBe(false);

      // Reusing revoked session cookie must fail with 401
      const afterLogoutMe = await request(app)
        .get('/api/auth/me')
        .set('Cookie', managerCookie);
      expect(afterLogoutMe.status).toBe(401);

      // Direct DB revocation check for admin session
      const adminTokenHash = hashSessionToken(
        decodeURIComponent(adminCookie.split('=')[1])
      );
      await testDb
        .update(schema.userSessions)
        .set({ revokedAt: new Date() })
        .where(eq(schema.userSessions.tokenHash, adminTokenHash));

      const adminAfterRevoke = await request(app)
        .get('/api/auth/me')
        .set('Cookie', adminCookie);
      expect(adminAfterRevoke.status).toBe(401);
    });

    it('14b. records append-only audit logs excluding sensitive fields and preserves logs after user/employee deletion', async () => {
      const logs = await testDb.select().from(schema.auditLogs);
      expect(logs.length).toBeGreaterThanOrEqual(4);

      const serialized = JSON.stringify(logs);
      expect(serialized).not.toContain('AdminStrong#2026!');
      expect(serialized).not.toContain('ManagerPass#2026');
      expect(serialized).not.toContain('scrypt$');

      // Deleting the linked employee sets users.employee_id to NULL without deleting audit_logs
      await testDb
        .delete(schema.employees)
        .where(eq(schema.employees.id, engEmpId));
      const logsAfterEmpDelete = await testDb.select().from(schema.auditLogs);
      expect(logsAfterEmpDelete.length).toBe(logs.length);
    });
  }
);
