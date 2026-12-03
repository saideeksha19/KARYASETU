import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '../src/db/schema.ts';
import { createApiApp } from '../src/server/app.ts';
import { hashPassword, hashSessionToken } from '../src/server/utils/crypto.ts';

const hasDbEnv = Boolean(
  process.env.SQL_HOST &&
    process.env.SQL_DB_NAME &&
    process.env.SQL_ADMIN_USER &&
    process.env.SQL_ADMIN_PASSWORD
);

function allMigrations(scope: string): string {
  return fs
    .readdirSync(path.resolve(process.cwd(), 'drizzle'))
    .filter((file) => /^\d+.*\.sql$/.test(file))
    .sort()
    .map((file) =>
      fs
        .readFileSync(path.resolve(process.cwd(), 'drizzle', file), 'utf8')
        .replaceAll('"public".', `"${scope}".`)
        .replaceAll('--> statement-breakpoint', '')
    )
    .join('\n');
}

describe.skipIf(!hasDbEnv)(
  'KARYASETU Step 11C: account lifecycle and password resets',
  () => {
    const testSchema = `karyasetu_test_accounts_${Date.now()}_${process.pid}`;
    let adminSetupPool: Pool;
    let testPool: Pool;
    let testDb: NodePgDatabase<typeof schema>;
    let app: ReturnType<typeof createApiApp>;

    let deptId: number;
    let employeeAId: number;
    let employeeBId: number;
    let adminId: number;
    let adminCookie: string;

    const ADMIN_EMAIL = 'account.admin@example.com';
    const ADMIN_PASSWORD = 'AccountAdmin#2026';

    async function login(email: string, password: string) {
      return request(app).post('/api/auth/login').send({ email, password });
    }

    function cookieFrom(response: request.Response): string {
      const header = response.headers['set-cookie'];
      const cookies = Array.isArray(header) ? header : [header];
      return cookies[0].split(';')[0];
    }

    function asAdmin(cookie: string) {
      return {
        get: (url: string) =>
          request(app).get(url).set('Cookie', cookie),
        post: (url: string, body?: unknown) =>
          request(app)
            .post(url)
            .set('Cookie', cookie)
            .set('X-Requested-With', 'XMLHttpRequest')
            .send(body as object),
        patch: (url: string, body?: unknown) =>
          request(app)
            .patch(url)
            .set('Cookie', cookie)
            .set('X-Requested-With', 'XMLHttpRequest')
            .send(body as object),
      };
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
        await setupClient.query(allMigrations(testSchema));
      } finally {
        setupClient.release();
      }

      testPool = new Pool({
        host: process.env.SQL_HOST,
        user: process.env.SQL_ADMIN_USER,
        password: process.env.SQL_ADMIN_PASSWORD,
        database: process.env.SQL_DB_NAME,
        max: 8,
        connectionTimeoutMillis: 15000,
        options: `-c search_path=${testSchema}`,
      });
      testDb = drizzle(testPool, { schema });
      app = createApiApp({
        database: testDb,
        pgPool: testPool,
        enableRequestLogging: false,
      });

      const [dept] = await testDb
        .insert(schema.departments)
        .values({ name: 'Accounts Lab', code: 'ACL', description: 'Test' })
        .returning();
      deptId = dept.id;

      const [empA, empB] = await testDb
        .insert(schema.employees)
        .values([
          {
            employeeCode: 'KS-ACC1',
            fullName: 'Account Subject One',
            email: 'subject.one@example.com',
            departmentId: deptId,
            designation: 'Engineer',
            joiningDate: '2025-01-06',
          },
          {
            employeeCode: 'KS-ACC2',
            fullName: 'Account Subject Two',
            email: 'subject.two@example.com',
            departmentId: deptId,
            designation: 'Analyst',
            joiningDate: '2025-02-10',
          },
        ])
        .returning();
      employeeAId = empA.id;
      employeeBId = empB.id;

      const [admin] = await testDb
        .insert(schema.users)
        .values({
          email: ADMIN_EMAIL,
          fullName: 'Account Administrator',
          passwordHash: await hashPassword(ADMIN_PASSWORD),
          role: 'admin',
          employeeId: employeeAId,
          isActive: true,
        })
        .returning();
      adminId = admin.id;

      // Manager/employee accounts for RBAC checks
      await testDb.insert(schema.users).values([
        {
          email: 'account.manager@example.com',
          fullName: 'Account Manager',
          passwordHash: await hashPassword('AccountManager#2026'),
          role: 'manager',
          employeeId: employeeBId,
          isActive: true,
        },
        {
          email: 'account.employee@example.com',
          fullName: 'Account Employee',
          passwordHash: await hashPassword('AccountEmployee#2026'),
          role: 'employee',
          employeeId: null,
          isActive: true,
        },
      ]);

      const adminLogin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
      expect(adminLogin.status).toBe(200);
      adminCookie = cookieFrom(adminLogin);
    }, 90000);

    afterAll(async () => {
      await testPool?.end();
      if (adminSetupPool) {
        await adminSetupPool.query(`DROP SCHEMA IF EXISTS "${testSchema}" CASCADE`);
        await adminSetupPool.end();
      }
    }, 60000);

    it('restricts account administration to administrators', async () => {
      const anonymous = await request(app).get('/api/users');
      expect(anonymous.status).toBe(401);

      for (const [email, password] of [
        ['account.manager@example.com', 'AccountManager#2026'],
        ['account.employee@example.com', 'AccountEmployee#2026'],
      ]) {
        const response = await login(email, password);
        expect(response.status).toBe(200);
        const cookie = cookieFrom(response);
        const denied = await request(app).get('/api/users').set('Cookie', cookie);
        expect(denied.status).toBe(403);
        expect(denied.body.error.code).toBe('FORBIDDEN');
      }

      const adminList = await asAdmin(adminCookie).get('/api/users');
      expect(adminList.status).toBe(200);
      expect(adminList.body.items.length).toBeGreaterThanOrEqual(3);
      expect(JSON.stringify(adminList.body)).not.toContain('passwordHash');
      expect(JSON.stringify(adminList.body)).not.toContain('scrypt$');
    });

    it('creates an account with an explicit password and audits it', async () => {
      const created = await asAdmin(adminCookie).post('/api/users', {
        fullName: 'Explicit Password',
        email: 'explicit.password@example.com',
        role: 'employee',
        password: 'ExplicitPass#2026',
      });

      expect(created.status).toBe(201);
      expect(created.body.account.email).toBe('explicit.password@example.com');
      expect(created.body.resetToken).toBeUndefined();
      expect(JSON.stringify(created.body)).not.toContain('ExplicitPass#2026');
      expect(JSON.stringify(created.body)).not.toContain('scrypt$');

      const signIn = await login('explicit.password@example.com', 'ExplicitPass#2026');
      expect(signIn.status).toBe(200);

      const duplicate = await asAdmin(adminCookie).post('/api/users', {
        fullName: 'Explicit Password',
        email: 'explicit.password@example.com',
        role: 'employee',
        password: 'ExplicitPass#2026',
      });
      expect(duplicate.status).toBe(409);
      expect(duplicate.body.error.code).toBe('CONFLICT');

      const invalid = await asAdmin(adminCookie).post('/api/users', {
        fullName: 'A',
        email: 'not-an-email',
        role: 'superuser',
        password: 'short',
      });
      expect(invalid.status).toBe(400);
      expect(invalid.body.error.code).toBe('VALIDATION_ERROR');

      const audit = await testDb
        .select()
        .from(schema.auditLogs)
        .where(eq(schema.auditLogs.entityType, 'user'));
      expect(audit.some((row) => row.action === 'create')).toBe(true);
      expect(JSON.stringify(audit)).not.toContain('ExplicitPass#2026');
    });

    it('issues a one-time hashed reset grant when no password is supplied', async () => {
      const created = await asAdmin(adminCookie).post('/api/users', {
        fullName: 'Reset Recipient',
        email: 'reset.recipient@example.com',
        role: 'employee',
      });

      expect(created.status).toBe(201);
      expect(typeof created.body.resetToken).toBe('string');
      expect(created.body.resetToken.length).toBeGreaterThanOrEqual(32);
      expect(new Date(created.body.resetTokenExpiresAt).getTime()).toBeGreaterThan(
        Date.now()
      );

      const rawToken: string = created.body.resetToken;
      const grants = await testDb
        .select()
        .from(schema.passwordResetTokens)
        .where(eq(schema.passwordResetTokens.userId, created.body.account.id));

      expect(grants).toHaveLength(1);
      expect(grants[0].tokenHash).toBe(hashSessionToken(rawToken));
      expect(grants[0].tokenHash).not.toBe(rawToken);
      expect(grants[0].usedAt).toBeNull();

      const auditText = JSON.stringify(
        await testDb.select().from(schema.auditLogs)
      );
      expect(auditText).not.toContain(rawToken);
      expect(auditText).not.toContain('passwordHash');

      // The account is unusable until the grant is redeemed.
      const unusable = await login(
        'reset.recipient@example.com',
        'Anything#2026x'
      );
      expect(unusable.status).toBe(401);
    });

    it('redeems the grant once, revokes existing sessions and rejects reuse', async () => {
      const account = await testDb
        .select()
        .from(schema.users)
        .where(eq(schema.users.email, 'reset.recipient@example.com'));
      const accountId = account[0].id;

      const issued = await asAdmin(adminCookie).post(
        `/api/users/${accountId}/password-reset`
      );
      expect(issued.status).toBe(201);
      const token: string = issued.body.token;

      const completed = await request(app)
        .post('/api/auth/password-reset/complete')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ token, newPassword: 'BrandNewPass#2027' });

      expect(completed.status).toBe(200);
      expect(completed.body.reset).toBe(true);
      expect(completed.body.email).toBeUndefined();

      const oldLogin = await login('reset.recipient@example.com', 'Unusable#2026x');
      expect(oldLogin.status).toBe(401);

      const newLogin = await login('reset.recipient@example.com', 'BrandNewPass#2027');
      expect(newLogin.status).toBe(200);
      const newCookie = cookieFrom(newLogin);

      const reused = await request(app)
        .post('/api/auth/password-reset/complete')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ token, newPassword: 'AnotherPass#2028' });
      expect(reused.status).toBe(400);
      expect(reused.body.error.code).toBe('BAD_REQUEST');

      const me = await request(app)
        .get('/api/auth/me')
        .set('Cookie', newCookie);
      expect(me.status).toBe(200);
      expect(me.body.user.email).toBe('reset.recipient@example.com');
    });

    it('supersedes older grants, rejects expired grants and weak passwords', async () => {
      const [account] = await testDb
        .select()
        .from(schema.users)
        .where(eq(schema.users.email, 'explicit.password@example.com'));

      const first = await asAdmin(adminCookie).post(
        `/api/users/${account.id}/password-reset`
      );
      const second = await asAdmin(adminCookie).post(
        `/api/users/${account.id}/password-reset`
      );
      expect(first.status).toBe(201);
      expect(second.status).toBe(201);
      expect(first.body.token).not.toBe(second.body.token);

      const firstRedemption = await request(app)
        .post('/api/auth/password-reset/complete')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ token: first.body.token, newPassword: 'Superseded#2027' });
      expect(firstRedemption.status).toBe(400);

      const weak = await request(app)
        .post('/api/auth/password-reset/complete')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ token: second.body.token, newPassword: 'weak' });
      expect(weak.status).toBe(400);
      expect(weak.body.error.code).toBe('VALIDATION_ERROR');

      // The weak attempt did not consume the grant.
      const valid = await request(app)
        .post('/api/auth/password-reset/complete')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ token: second.body.token, newPassword: 'ValidReset#2027' });
      expect(valid.status).toBe(200);

      const [expiredGrant] = await testDb
        .insert(schema.passwordResetTokens)
        .values({
          userId: account.id,
          tokenHash: hashSessionToken('expired-token-value-'.padEnd(48, 'x')),
          expiresAt: new Date(Date.now() - 60_000),
          createdByUserId: adminId,
        })
        .returning();
      expect(expiredGrant.id).toBeGreaterThan(0);

      const expired = await request(app)
        .post('/api/auth/password-reset/complete')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          token: 'expired-token-value-'.padEnd(48, 'x'),
          newPassword: 'ExpiredPass#2027',
        });
      expect(expired.status).toBe(400);

      // Completing a reset revokes every session that existed beforehand.
      const liveSession = await login(
        'explicit.password@example.com',
        'ValidReset#2027'
      );
      expect(liveSession.status).toBe(200);
      const preResetCookie = cookieFrom(liveSession);

      const grant = await asAdmin(adminCookie).post(
        `/api/users/${account.id}/password-reset`
      );
      expect(grant.status).toBe(201);

      const rotated = await request(app)
        .post('/api/auth/password-reset/complete')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ token: grant.body.token, newPassword: 'PostReset#2028' });
      expect(rotated.status).toBe(200);

      const staleSession = await request(app)
        .get('/api/auth/me')
        .set('Cookie', preResetCookie);
      expect(staleSession.status).toBe(401);

      const postLogin = await login(
        'explicit.password@example.com',
        'PostReset#2028'
      );
      expect(postLogin.status).toBe(200);
    });

    it('disables accounts safely, revokes sessions and blocks self/last-admin lockout', async () => {
      const employeeAccount = await testDb
        .select()
        .from(schema.users)
        .where(eq(schema.users.email, 'account.employee@example.com'));
      const targetId = employeeAccount[0].id;

      const employeeLogin = await login(
        'account.employee@example.com',
        'AccountEmployee#2026'
      );
      expect(employeeLogin.status).toBe(200);
      const employeeCookie = cookieFrom(employeeLogin);

      const disabled = await asAdmin(adminCookie).post(
        `/api/users/${targetId}/status`,
        { isActive: false }
      );
      expect(disabled.status).toBe(200);
      expect(disabled.body.account.isActive).toBe(false);
      expect(disabled.body.sessionsRevoked).toBeGreaterThanOrEqual(1);

      const revoked = await request(app)
        .get('/api/auth/me')
        .set('Cookie', employeeCookie);
      expect(revoked.status).toBe(401);

      const blockedLogin = await login(
        'account.employee@example.com',
        'AccountEmployee#2026'
      );
      expect(blockedLogin.status).toBe(403);

      const resetForDisabled = await asAdmin(adminCookie).post(
        `/api/users/${targetId}/password-reset`
      );
      expect(resetForDisabled.status).toBe(400);

      const enabled = await asAdmin(adminCookie).post(
        `/api/users/${targetId}/status`,
        { isActive: true }
      );
      expect(enabled.status).toBe(200);
      const signedInAgain = await login(
        'account.employee@example.com',
        'AccountEmployee#2026'
      );
      expect(signedInAgain.status).toBe(200);

      const selfDisable = await asAdmin(adminCookie).post(
        `/api/users/${adminId}/status`,
        { isActive: false }
      );
      expect(selfDisable.status).toBe(409);

      const selfDemote = await asAdmin(adminCookie).patch(`/api/users/${adminId}`, {
        role: 'employee',
      });
      expect(selfDemote.status).toBe(409);
      expect(selfDemote.body.error.message).toMatch(/active administrator/i);

      const emptyPatch = await asAdmin(adminCookie).patch(`/api/users/${targetId}`, {});
      expect(emptyPatch.status).toBe(400);

      const managerWithoutScope = await asAdmin(adminCookie).post('/api/users', {
        fullName: 'Scopeless Manager',
        email: 'scopeless.manager@example.com',
        role: 'manager',
        password: 'ScopelessMgr#2026',
      });
      expect(managerWithoutScope.status).toBe(400);
      expect(managerWithoutScope.body.error.message).toMatch(/employee record/i);
    });

    it('validates role and employee-link changes', async () => {
      const [account] = await testDb
        .select()
        .from(schema.users)
        .where(eq(schema.users.email, 'account.employee@example.com'));

      const linkConflict = await asAdmin(adminCookie).patch(
        `/api/users/${account.id}`,
        { employeeId: employeeAId }
      );
      expect(linkConflict.status).toBe(409);

      const unknownEmployee = await asAdmin(adminCookie).patch(
        `/api/users/${account.id}`,
        { employeeId: 999_999 }
      );
      expect(unknownEmployee.status).toBe(404);

      // Another user already owns employeeB; linking it must conflict.
      const promoted = await asAdmin(adminCookie).patch(
        `/api/users/${account.id}`,
        { role: 'manager', employeeId: employeeBId }
      );
      expect(promoted.status).toBe(409);

      const managerWithoutScope = await asAdmin(adminCookie).patch(
        `/api/users/${account.id}`,
        { role: 'manager' }
      );
      expect(managerWithoutScope.status).toBe(400);
      expect(managerWithoutScope.body.error.message).toMatch(/employee record/i);

      const renamed = await asAdmin(adminCookie).patch(
        `/api/users/${account.id}`,
        { fullName: 'Account Employee Renamed' }
      );
      expect(renamed.status).toBe(200);
      expect(renamed.body.account.fullName).toBe('Account Employee Renamed');
    });
  }
);
