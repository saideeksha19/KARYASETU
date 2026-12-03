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
import { hashPassword } from '../src/server/utils/crypto.ts';

const hasDbEnv = Boolean(
  process.env.SQL_HOST &&
    process.env.SQL_DB_NAME &&
    process.env.SQL_ADMIN_USER &&
    process.env.SQL_ADMIN_PASSWORD
);

describe.skipIf(!hasDbEnv)(
  'KARYASETU Step 9: Recognition Hub & Audit History Backend APIs',
  () => {
    const testSchema = `karyasetu_test_rec_${Date.now()}_${process.pid}`;
    let adminSetupPool: Pool;
    let testPool: Pool;
    let testDb: NodePgDatabase<typeof schema>;
    let app: ReturnType<typeof createApiApp>;

    let engDeptId: number;
    let aidDeptId: number;

    let adminEmpId: number;
    let engMgrEmpId: number;
    let engDevEmpId: number;
    let aidEmpId: number;
    let archivedEmpId: number;

    let engTaskId: number;
    let aidTaskId: number;
    let engGoalId: number;
    let aidGoalId: number;

    let adminCookie: string;
    let managerCookie: string;
    let employeeCookie: string;
    let aidEmployeeCookie: string;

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
      app = createApiApp({ database: testDb, pgPool: testPool });

      // 1. Departments
      const [engDept, aidDept] = await testDb
        .insert(schema.departments)
        .values([
          { name: 'Engineering', code: 'ENG', description: 'Platform engineering' },
          { name: 'AI & Data', code: 'AID', description: 'Applied AI' },
        ])
        .returning();
      engDeptId = engDept.id;
      aidDeptId = aidDept.id;

      // 2. Employees
      const [adminEmp, mgrEmp, devEmp, aidEmp, archivedEmp] = await testDb
        .insert(schema.employees)
        .values([
          {
            employeeCode: 'KS-9001',
            fullName: 'Aarav Admin',
            email: 'aarav.admin@example.com',
            departmentId: engDeptId,
            designation: 'VP Engineering',
            joiningDate: '2022-01-10',
            employmentStatus: 'active',
            weeklyCapacityHours: 40,
          },
          {
            employeeCode: 'KS-9002',
            fullName: 'Maya Manager',
            email: 'maya.manager@example.com',
            departmentId: engDeptId,
            designation: 'Engineering Manager',
            joiningDate: '2023-03-15',
            employmentStatus: 'active',
            weeklyCapacityHours: 40,
          },
          {
            employeeCode: 'KS-9003',
            fullName: 'Kabir Developer',
            email: 'kabir.dev@example.com',
            departmentId: engDeptId,
            designation: 'Backend Engineer',
            joiningDate: '2024-05-01',
            employmentStatus: 'active',
            weeklyCapacityHours: 40,
          },
          {
            employeeCode: 'KS-9004',
            fullName: 'Zoya Analyst',
            email: 'zoya.analyst@example.com',
            departmentId: aidDeptId,
            designation: 'ML Engineer',
            joiningDate: '2024-08-12',
            employmentStatus: 'active',
            weeklyCapacityHours: 40,
          },
          {
            employeeCode: 'KS-9005',
            fullName: 'Archived Former Engineer',
            email: 'former.eng@example.com',
            departmentId: engDeptId,
            designation: 'Former Engineer',
            joiningDate: '2021-01-01',
            employmentStatus: 'archived',
            archivedAt: new Date(),
            weeklyCapacityHours: 40,
          },
        ])
        .returning();

      adminEmpId = adminEmp.id;
      engMgrEmpId = mgrEmp.id;
      engDevEmpId = devEmp.id;
      aidEmpId = aidEmp.id;
      archivedEmpId = archivedEmp.id;

      // 3. Workload tasks & Development goals for link validation
      const [engTask, aidTask] = await testDb
        .insert(schema.workloadTasks)
        .values([
          {
            employeeId: engDevEmpId,
            title: 'Zero-Downtime Auth Migration',
            projectArea: 'Security',
            estimatedHours: '12.0',
            priority: 'high',
            status: 'completed',
          },
          {
            employeeId: aidEmpId,
            title: 'Embedding Pipeline Optimization',
            projectArea: 'Search',
            estimatedHours: '10.0',
            priority: 'medium',
            status: 'completed',
          },
        ])
        .returning();
      engTaskId = engTask.id;
      aidTaskId = aidTask.id;

      const [engGoal, aidGoal] = await testDb
        .insert(schema.developmentGoals)
        .values([
          {
            employeeId: engDevEmpId,
            title: 'Master Distributed PostgreSQL Tuning',
            description: 'Deepen Postgres observability and indexing skills.',
            status: 'in_progress',
            progressPct: 50,
          },
          {
            employeeId: aidEmpId,
            title: 'Productionize LLM Evals',
            description: 'Build repeatable evaluation harnesses.',
            status: 'in_progress',
            progressPct: 40,
          },
        ])
        .returning();
      engGoalId = engGoal.id;
      aidGoalId = aidGoal.id;

      // 4. Users & Auth sessions
      const bootRes = await request(app).post('/api/auth/bootstrap').send({
        fullName: 'Aarav Admin',
        email: 'aarav.admin@example.com',
        password: 'AdminPassword#2026!',
        employeeId: adminEmpId,
      });
      expect(bootRes.status).toBe(201);
      adminCookie = bootRes.headers['set-cookie'][0].split(';')[0];

      const mgrHash = await hashPassword('ManagerPass#2026!');
      const empHash = await hashPassword('EmployeePass#2026!');
      await testDb.insert(schema.users).values([
        {
          email: 'maya.manager@example.com',
          fullName: 'Maya Manager',
          passwordHash: mgrHash,
          role: 'manager',
          employeeId: engMgrEmpId,
          isActive: true,
        },
        {
          email: 'kabir.dev@example.com',
          fullName: 'Kabir Developer',
          passwordHash: empHash,
          role: 'employee',
          employeeId: engDevEmpId,
          isActive: true,
        },
        {
          email: 'zoya.analyst@example.com',
          fullName: 'Zoya Analyst',
          passwordHash: empHash,
          role: 'employee',
          employeeId: aidEmpId,
          isActive: true,
        },
      ]);

      const mgrLogin = await request(app).post('/api/auth/login').send({
        email: 'maya.manager@example.com',
        password: 'ManagerPass#2026!',
      });
      expect(mgrLogin.status).toBe(200);
      managerCookie = mgrLogin.headers['set-cookie'][0].split(';')[0];

      const empLogin = await request(app).post('/api/auth/login').send({
        email: 'kabir.dev@example.com',
        password: 'EmployeePass#2026!',
      });
      expect(empLogin.status).toBe(200);
      employeeCookie = empLogin.headers['set-cookie'][0].split(';')[0];

      const aidLogin = await request(app).post('/api/auth/login').send({
        email: 'zoya.analyst@example.com',
        password: 'EmployeePass#2026!',
      });
      expect(aidLogin.status).toBe(200);
      aidEmployeeCookie = aidLogin.headers['set-cookie'][0].split(';')[0];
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

    it('supports recognition CRUD, linked task/goal validation, search/filter/sorting/pagination, and strict update guards', async () => {
      // Unauthenticated requests are rejected with 401
      const unauthList = await request(app).get('/api/recognitions');
      expect(unauthList.status).toBe(401);

      // Employee cannot create recognitions -> 403
      const empCreate = await request(app)
        .post('/api/recognitions')
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          recipientEmployeeId: engDevEmpId,
          category: 'technical_craft',
          title: 'Self Praise Attempt',
          message: 'Employees should not be able to nominate directly.',
        });
      expect(empCreate.status).toBe(403);

      // Manager cannot create recognition for another department -> 403
      const crossDeptCreate = await request(app)
        .post('/api/recognitions')
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          recipientEmployeeId: aidEmpId,
          category: 'collaboration',
          title: 'Cross Department Praise',
          message: 'Attempting to recognize an employee outside Engineering.',
        });
      expect(crossDeptCreate.status).toBe(403);

      // Linked workload task belonging to a different employee -> 400 BadRequest
      const badTaskLink = await request(app)
        .post('/api/recognitions')
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          recipientEmployeeId: engDevEmpId,
          category: 'delivery_impact',
          title: 'Mismatched Task Link',
          message: 'Linking Zoya task to Kabir recognition must fail.',
          relatedTaskId: aidTaskId,
        });
      expect(badTaskLink.status).toBe(400);

      // Linked goal belonging to a different employee -> 400 BadRequest
      const badGoalLink = await request(app)
        .post('/api/recognitions')
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          recipientEmployeeId: engDevEmpId,
          category: 'technical_craft',
          title: 'Mismatched Goal Link',
          message: 'Linking Zoya goal to Kabir recognition must fail.',
          relatedGoalId: aidGoalId,
        });
      expect(badGoalLink.status).toBe(400);

      // Nonexistent linked task -> 404
      const missingTaskLink = await request(app)
        .post('/api/recognitions')
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          recipientEmployeeId: engDevEmpId,
          category: 'delivery_impact',
          title: 'Missing Task Link',
          message: 'Nonexistent workload task ID must return 404.',
          relatedTaskId: 999999,
        });
      expect(missingTaskLink.status).toBe(404);

      // Manager creates recognition for Kabir with valid linked task & goal
      const mgrCreate = await request(app)
        .post('/api/recognitions')
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          recipientEmployeeId: engDevEmpId,
          category: 'delivery_impact',
          title: 'Zero-Downtime Auth Rollout',
          message: 'Led the zero-downtime auth cutover cleanly with zero regressions.',
          relatedTaskId: engTaskId,
          relatedGoalId: engGoalId,
        });
      expect(mgrCreate.status).toBe(201);
      expect(mgrCreate.body.recognition.moderationStatus).toBe('approved');
      expect(mgrCreate.body.recognition.relatedTaskId).toBe(engTaskId);
      expect(mgrCreate.body.recognition.relatedGoalId).toBe(engGoalId);
      // Moderation details must not be exposed to manager on create
      expect(mgrCreate.body.recognition).not.toHaveProperty('moderatedByUserId');
      expect(mgrCreate.body.recognition).not.toHaveProperty('moderationReason');
      const rec1Id = mgrCreate.body.recognition.id as number;

      // Admin creates a recognition for Zoya in AID department
      const adminCreateAid = await request(app)
        .post('/api/recognitions')
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          recipientEmployeeId: aidEmpId,
          category: 'innovation',
          title: 'Fast Vector Retrieval Breakthrough',
          message: 'Reduced embedding retrieval p95 latency by 45% across search.',
          relatedTaskId: aidTaskId,
          relatedGoalId: aidGoalId,
        });
      expect(adminCreateAid.status).toBe(201);
      const rec2Id = adminCreateAid.body.recognition.id as number;

      // Manager creates a second recognition for Kabir for pagination/filter testing
      const mgrCreate2 = await request(app)
        .post('/api/recognitions')
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          recipientEmployeeId: engDevEmpId,
          category: 'mentorship',
          title: 'Onboarding Architecture Walkthroughs',
          message: 'Mentored two new engineers on Postgres query plans and safety.',
        });
      expect(mgrCreate2.status).toBe(201);
      const rec3Id = mgrCreate2.body.recognition.id as number;

      // Update restrictions: reject moderationStatus or recipientEmployeeId in PATCH body
      const badPatchStatus = await request(app)
        .patch(`/api/recognitions/${rec1Id}`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          moderationStatus: 'hidden',
        });
      expect(badPatchStatus.status).toBe(400);

      const badPatchRecipient = await request(app)
        .patch(`/api/recognitions/${rec1Id}`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          recipientEmployeeId: aidEmpId,
        });
      expect(badPatchRecipient.status).toBe(400);

      // Employee cannot update recognition -> 403
      const empPatch = await request(app)
        .patch(`/api/recognitions/${rec1Id}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ title: 'Tampered Title' });
      expect(empPatch.status).toBe(403);

      // Manager cannot update cross-department recognition -> 403
      const mgrCrossPatch = await request(app)
        .patch(`/api/recognitions/${rec2Id}`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ title: 'Cross Dept Tamper' });
      expect(mgrCrossPatch.status).toBe(403);

      // Manager updates permitted fields on own-department approved recognition
      const mgrPatch = await request(app)
        .patch(`/api/recognitions/${rec1Id}`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          title: 'Zero-Downtime Auth Rollout Champion',
          category: 'technical_craft',
        });
      expect(mgrPatch.status).toBe(200);
      expect(mgrPatch.body.recognition.title).toBe(
        'Zero-Downtime Auth Rollout Champion'
      );
      expect(mgrPatch.body.recognition.category).toBe('technical_craft');
      expect(mgrPatch.body.recognition).not.toHaveProperty('moderatedByUserId');

      // Search, filtering, sorting, and pagination
      const today = new Date().toISOString().slice(0, 10);
      const searchRes = await request(app)
        .get(
          `/api/recognitions?search=Vector&departmentId=${aidDeptId}&category=innovation&fromDate=${today}&toDate=${today}&sortBy=title&sortOrder=asc&page=1&pageSize=5`
        )
        .set('Cookie', adminCookie);
      expect(searchRes.status).toBe(200);
      expect(searchRes.body.items).toHaveLength(1);
      expect(searchRes.body.items[0].id).toBe(rec2Id);

      const pageRes = await request(app)
        .get('/api/recognitions?sortBy=title&sortOrder=asc&page=1&pageSize=2')
        .set('Cookie', adminCookie);
      expect(pageRes.status).toBe(200);
      expect(pageRes.body.items).toHaveLength(2);
      expect(pageRes.body.pagination.totalItems).toBe(3);
      expect(pageRes.body.pagination.totalPages).toBe(2);
      expect(pageRes.body.pagination.hasNextPage).toBe(true);

      // Invalid date range -> 400
      const badDateRange = await request(app)
        .get('/api/recognitions?fromDate=2026-12-10&toDate=2026-12-01')
        .set('Cookie', adminCookie);
      expect(badDateRange.status).toBe(400);

      // Details endpoint returns enriched fields
      const detailRes = await request(app)
        .get(`/api/recognitions/${rec3Id}`)
        .set('Cookie', employeeCookie);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.recognition.recipientName).toBe('Kabir Developer');
      expect(detailRes.body.recognition).not.toHaveProperty('moderationReason');
    });

    it('enforces moderation permissions, hides flagged/hidden recognitions from non-admins, and blocks archived-employee mutations', async () => {
      // Seed an approved recognition for archived employee + another for Kabir
      const [archivedRec] = await testDb
        .insert(schema.recognitions)
        .values({
          recipientEmployeeId: archivedEmpId,
          nominatorUserId: 1,
          category: 'delivery_impact',
          title: 'Legacy Platform Launch',
          message: 'Delivered the legacy platform before departing.',
          moderationStatus: 'approved',
        })
        .returning();

      const kabirRecRes = await request(app)
        .post('/api/recognitions')
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          recipientEmployeeId: engDevEmpId,
          category: 'collaboration',
          title: 'Cross-Team Incident Triage',
          message: 'Resolved staging outage alongside platform operations.',
        });
      expect(kabirRecRes.status).toBe(201);
      const triageRecId = kabirRecRes.body.recognition.id as number;

      // Archived employee cannot receive new recognitions -> 409 Conflict
      const archivedCreate = await request(app)
        .post('/api/recognitions')
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          recipientEmployeeId: archivedEmpId,
          category: 'collaboration',
          title: 'Archived Attempt',
          message: 'Cannot recognize an archived employee.',
        });
      expect(archivedCreate.status).toBe(409);

      // Archived employee recognition cannot be updated -> 409 Conflict
      const archivedUpdate = await request(app)
        .patch(`/api/recognitions/${archivedRec.id}`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          title: 'Updated Archived Recognition',
        });
      expect(archivedUpdate.status).toBe(409);

      // Archived recognition excluded by default even for admin, included only with ?includeArchived=true
      const adminDefaultList = await request(app)
        .get('/api/recognitions')
        .set('Cookie', adminCookie);
      expect(adminDefaultList.status).toBe(200);
      expect(
        adminDefaultList.body.items.some((r: { id: number }) => r.id === archivedRec.id)
      ).toBe(false);

      const adminArchivedList = await request(app)
        .get('/api/recognitions?includeArchived=true')
        .set('Cookie', adminCookie);
      expect(adminArchivedList.status).toBe(200);
      expect(
        adminArchivedList.body.items.some((r: { id: number }) => r.id === archivedRec.id)
      ).toBe(true);

      // Non-admins get 403 for ?includeArchived=true and archived detail
      const mgrArchivedList = await request(app)
        .get('/api/recognitions?includeArchived=true')
        .set('Cookie', managerCookie);
      expect(mgrArchivedList.status).toBe(403);

      const mgrArchivedDetail = await request(app)
        .get(`/api/recognitions/${archivedRec.id}`)
        .set('Cookie', managerCookie);
      expect(mgrArchivedDetail.status).toBe(403);

      // Manager and employee cannot moderate -> 403
      const mgrModerate = await request(app)
        .post(`/api/recognitions/${triageRecId}/moderate`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          moderationStatus: 'flagged',
          moderationReason: 'Needs policy review.',
        });
      expect(mgrModerate.status).toBe(403);

      const empModerate = await request(app)
        .post(`/api/recognitions/${triageRecId}/moderate`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          moderationStatus: 'hidden',
          moderationReason: 'Trying to hide.',
        });
      expect(empModerate.status).toBe(403);

      // Flagging or hiding without a sufficient moderationReason fails validation -> 400
      const flagNoReason = await request(app)
        .post(`/api/recognitions/${triageRecId}/moderate`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          moderationStatus: 'flagged',
        });
      expect(flagNoReason.status).toBe(400);

      // Admin flags recognition -> hidden from employee & manager, manager cannot edit flagged
      const flagRes = await request(app)
        .post(`/api/recognitions/${triageRecId}/moderate`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          moderationStatus: 'flagged',
          moderationReason: 'Contains internal incident ticket details requiring edit.',
        });
      expect(flagRes.status).toBe(200);
      expect(flagRes.body.recognition.moderationStatus).toBe('flagged');
      expect(flagRes.body.recognition.moderationReason).toContain(
        'internal incident ticket'
      );

      // Same moderationStatus transition -> 409 Conflict
      const duplicateMod = await request(app)
        .post(`/api/recognitions/${triageRecId}/moderate`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          moderationStatus: 'flagged',
          moderationReason: 'Already flagged.',
        });
      expect(duplicateMod.status).toBe(409);

      // Employee & Manager list must exclude flagged recognition
      const empListAfterFlag = await request(app)
        .get('/api/recognitions')
        .set('Cookie', employeeCookie);
      expect(empListAfterFlag.status).toBe(200);
      expect(
        empListAfterFlag.body.items.some((r: { id: number }) => r.id === triageRecId)
      ).toBe(false);

      const mgrListAfterFlag = await request(app)
        .get('/api/recognitions')
        .set('Cookie', managerCookie);
      expect(mgrListAfterFlag.status).toBe(200);
      expect(
        mgrListAfterFlag.body.items.some((r: { id: number }) => r.id === triageRecId)
      ).toBe(false);

      // Employee & Manager direct GET or ?moderationStatus=flagged -> 403
      expect(
        (
          await request(app)
            .get(`/api/recognitions/${triageRecId}`)
            .set('Cookie', employeeCookie)
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .get(`/api/recognitions/${triageRecId}`)
            .set('Cookie', managerCookie)
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .get('/api/recognitions?moderationStatus=flagged')
            .set('Cookie', managerCookie)
        ).status
      ).toBe(403);

      // Manager cannot edit a flagged recognition -> 403
      const mgrEditFlagged = await request(app)
        .patch(`/api/recognitions/${triageRecId}`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ title: 'Sanitized Title' });
      expect(mgrEditFlagged.status).toBe(403);

      // Admin hides recognition, then restores to approved
      const hideRes = await request(app)
        .post(`/api/recognitions/${triageRecId}/moderate`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          moderationStatus: 'hidden',
          moderationReason: 'Confirmed inappropriate wording.',
        });
      expect(hideRes.status).toBe(200);
      expect(hideRes.body.recognition.moderationStatus).toBe('hidden');

      const adminFlaggedCheck = await request(app)
        .get('/api/recognitions?moderationStatus=hidden')
        .set('Cookie', adminCookie);
      expect(adminFlaggedCheck.status).toBe(200);
      expect(
        adminFlaggedCheck.body.items.some(
          (r: { id: number; moderatedByName: string | null }) =>
            r.id === triageRecId && r.moderatedByName === 'Aarav Admin'
        )
      ).toBe(true);

      const approveRes = await request(app)
        .post(`/api/recognitions/${triageRecId}/moderate`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          moderationStatus: 'approved',
          moderationReason: 'Cleared after review.',
        });
      expect(approveRes.status).toBe(200);
      expect(approveRes.body.recognition.moderationStatus).toBe('approved');

      // Employee URL-IDOR & manager cross-department checks
      expect(
        (
          await request(app)
            .get(`/api/recognitions?employeeId=${aidEmpId}`)
            .set('Cookie', employeeCookie)
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .get(`/api/recognitions?departmentId=${aidDeptId}`)
            .set('Cookie', employeeCookie)
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .get(`/api/recognitions?departmentId=${aidDeptId}`)
            .set('Cookie', managerCookie)
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .get(`/api/recognitions?employeeId=${aidEmpId}`)
            .set('Cookie', managerCookie)
        ).status
      ).toBe(403);

      // Zoya (AID) cannot fetch Kabir's (ENG) recognition by ID -> 403
      expect(
        (
          await request(app)
            .get(`/api/recognitions/${triageRecId}`)
            .set('Cookie', aidEmployeeCookie)
        ).status
      ).toBe(403);
    });

    it('enforces admin-only read-only audit history, rejects tampering/unauthorized actions, redacts sensitive keys, and preserves snapshots after entity deletion', async () => {
      // Count existing audit logs before executing forbidden requests
      const initialAuditRes = await request(app)
        .get('/api/audit-logs?pageSize=100')
        .set('Cookie', adminCookie);
      expect(initialAuditRes.status).toBe(200);
      const initialCount = initialAuditRes.body.pagination.totalItems as number;
      expect(initialCount).toBeGreaterThan(0);

      // Perform several failed/unauthorized recognition mutations -> must NOT produce misleading audit entries
      const failed1 = await request(app)
        .post('/api/recognitions')
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          recipientEmployeeId: engDevEmpId,
          category: 'innovation',
          title: 'Unauthorized',
          message: 'Should fail cleanly without audit log.',
        });
      expect(failed1.status).toBe(403);

      const failed2 = await request(app)
        .post('/api/recognitions')
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          recipientEmployeeId: archivedEmpId,
          category: 'innovation',
          title: 'Archived Conflict',
          message: 'Should fail with 409 without audit log.',
        });
      expect(failed2.status).toBe(409);

      const afterFailedAuditRes = await request(app)
        .get('/api/audit-logs?pageSize=100')
        .set('Cookie', adminCookie);
      expect(afterFailedAuditRes.status).toBe(200);
      expect(afterFailedAuditRes.body.pagination.totalItems).toBe(initialCount);

      // Non-admins cannot read audit logs -> 403
      expect(
        (
          await request(app)
            .get('/api/audit-logs')
            .set('Cookie', managerCookie)
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .get('/api/audit-logs')
            .set('Cookie', employeeCookie)
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .get(`/api/audit-logs/${initialAuditRes.body.items[0].id}`)
            .set('Cookie', managerCookie)
        ).status
      ).toBe(403);
      expect(
        (await request(app).get('/api/audit-logs')).status
      ).toBe(401);

      // Strictly read-only: POST/PATCH/DELETE on /api/audit-logs return 404
      expect(
        (
          await request(app)
            .post('/api/audit-logs')
            .set('Cookie', adminCookie)
            .set('X-Requested-With', 'XMLHttpRequest')
            .send({ action: 'delete' })
        ).status
      ).toBe(404);
      expect(
        (
          await request(app)
            .patch(`/api/audit-logs/${initialAuditRes.body.items[0].id}`)
            .set('Cookie', adminCookie)
            .set('X-Requested-With', 'XMLHttpRequest')
            .send({ actorEmail: 'tampered@example.com' })
        ).status
      ).toBe(404);
      expect(
        (
          await request(app)
            .delete(`/api/audit-logs/${initialAuditRes.body.items[0].id}`)
            .set('Cookie', adminCookie)
            .set('X-Requested-With', 'XMLHttpRequest')
        ).status
      ).toBe(404);

      // Verify recognition create, update, and moderate audit logs exist with accurate metadata
      const recCreateAudit = await request(app)
        .get('/api/audit-logs?entityType=recognition&action=create')
        .set('Cookie', adminCookie);
      expect(recCreateAudit.status).toBe(200);
      expect(recCreateAudit.body.items.length).toBeGreaterThanOrEqual(4);
      expect(recCreateAudit.body.items[0].entityType).toBe('recognition');

      const recModerateAudit = await request(app)
        .get('/api/audit-logs?entityType=recognition&action=moderate&actorEmail=aarav')
        .set('Cookie', adminCookie);
      expect(recModerateAudit.status).toBe(200);
      expect(recModerateAudit.body.items.length).toBeGreaterThanOrEqual(3);
      const firstModAudit = recModerateAudit.body.items[0];
      expect(firstModAudit.actorEmail).toBe('aarav.admin@example.com');
      expect(firstModAudit.actorRole).toBe('admin');
      expect(firstModAudit.actorName).toBe('Aarav Admin');
      expect(firstModAudit.createdAt).toBeTruthy();

      const auditDetail = await request(app)
        .get(`/api/audit-logs/${firstModAudit.id}`)
        .set('Cookie', adminCookie);
      expect(auditDetail.status).toBe(200);
      expect(auditDetail.body.auditLog.id).toBe(firstModAudit.id);
      expect(auditDetail.body.auditLog.changes.moderationStatus).toBeDefined();

      // Verify defense-in-depth redaction of sensitive keys and private workload check-in/follow-up notes
      const [sensitiveCheckinAudit] = await testDb
        .insert(schema.auditLogs)
        .values([
          {
            actorUserId: null,
            actorEmail: 'system-test@example.com',
            actorRole: 'employee',
            entityType: 'workload_checkin',
            entityId: 777,
            entityLabel: 'KS-9003 · 2026-11-23',
            action: 'create',
            changesJson: {
              weekStartDate: '2026-11-23',
              energyLevel: 1,
              note: 'BURNOUT_PRIVATE_NOTE_MUST_BE_REDACTED',
              password: 'secret-password-value',
              nested: {
                notes: 'NESTED_PRIVATE_NOTE',
                token: 'secret-token-value',
              },
            },
          },
        ])
        .returning();

      const redactedDetail = await request(app)
        .get(`/api/audit-logs/${sensitiveCheckinAudit.id}`)
        .set('Cookie', adminCookie);
      expect(redactedDetail.status).toBe(200);
      const changes = redactedDetail.body.auditLog.changes;
      expect(changes.weekStartDate).toBe('2026-11-23');
      expect(changes.energyLevel).toBe('[REDACTED]');
      expect(changes.note).toBe('[REDACTED]');
      expect(changes.password).toBe('[REDACTED]');
      expect(changes.nested.notes).toBe('[REDACTED]');
      expect(changes.nested.token).toBe('[REDACTED]');
      expect(JSON.stringify(redactedDetail.body)).not.toContain(
        'BURNOUT_PRIVATE_NOTE_MUST_BE_REDACTED'
      );
      expect(JSON.stringify(redactedDetail.body)).not.toContain(
        'NESTED_PRIVATE_NOTE'
      );

      // Snapshot preservation after permanent deletion of an entity:
      // Create a temporary employee via API -> permanently delete -> audit snapshot remains readable!
      const tempEmpCreate = await request(app)
        .post('/api/employees')
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeCode: 'KS-9099',
          fullName: 'Temporary Audit Subject',
          email: 'temp.audit@example.com',
          departmentId: engDeptId,
          designation: 'QA Engineer',
          joiningDate: '2026-01-15',
          employmentStatus: 'active',
          weeklyCapacityHours: 40,
        });
      expect(tempEmpCreate.status).toBe(201);
      const tempEmpId = tempEmpCreate.body.employee.id as number;

      const tempEmpDelete = await request(app)
        .delete(`/api/employees/${tempEmpId}`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ confirmEmployeeCode: 'KS-9099' });
      expect(tempEmpDelete.status).toBe(200);

      // Confirm employee is permanently deleted
      const empRowsAfterDelete = await testDb
        .select()
        .from(schema.employees)
        .where(eq(schema.employees.id, tempEmpId));
      expect(empRowsAfterDelete).toHaveLength(0);

      // Audit logs for that deleted employee remain intact and retrievable via API
      const deletedEntityAudit = await request(app)
        .get(`/api/audit-logs?entityType=employee&entityId=${tempEmpId}&sortBy=createdAt&sortOrder=desc`)
        .set('Cookie', adminCookie);
      expect(deletedEntityAudit.status).toBe(200);
      expect(deletedEntityAudit.body.items.length).toBeGreaterThanOrEqual(2);
      const deleteEntry = deletedEntityAudit.body.items.find(
        (item: { action: string }) => item.action === 'delete'
      );
      expect(deleteEntry).toBeDefined();
      expect(deleteEntry.entityId).toBe(tempEmpId);
      expect(deleteEntry.entityLabel).toContain('KS-9099');

      // Audit log search + date range validation
      const today = new Date().toISOString().slice(0, 10);
      const auditSearch = await request(app)
        .get(`/api/audit-logs?search=KS-9099&fromDate=${today}&toDate=${today}`)
        .set('Cookie', adminCookie);
      expect(auditSearch.status).toBe(200);
      expect(auditSearch.body.items.length).toBeGreaterThanOrEqual(2);

      const invalidAuditDates = await request(app)
        .get('/api/audit-logs?fromDate=2026-12-30&toDate=2026-12-01')
        .set('Cookie', adminCookie);
      expect(invalidAuditDates.status).toBe(400);
    });
  }
);
