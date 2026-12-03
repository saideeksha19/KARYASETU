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
  'KARYASETU Step 7: Workload Pulse Backend APIs',
  () => {
    const testSchema = `karyasetu_test_workload_${Date.now()}_${process.pid}`;
    let adminSetupPool: Pool;
    let testPool: Pool;
    let testDb: NodePgDatabase<typeof schema>;
    let app: ReturnType<typeof createApiApp>;

    let engDeptId: number;
    let aidDeptId: number;
    let emptyDeptId: number;

    let adminEmpId: number;
    let managerEmpId: number;
    let engDevEmpId: number;
    let engPeerEmpId: number;
    let aidEmpId: number;
    let archivedEngEmpId: number;

    let adminCookie: string;
    let managerCookie: string;
    let employeeCookie: string;
    let engPeerCookie: string;
    let aidEmpCookie: string;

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
      const [engDept, aidDept, emptyDept] = await testDb
        .insert(schema.departments)
        .values([
          { name: 'Engineering', code: 'ENG', description: 'Platform engineering' },
          { name: 'AI & Data', code: 'AID', description: 'Applied AI' },
          { name: 'Zero Lab', code: 'ZRO', description: 'Empty unit' },
        ])
        .returning();
      engDeptId = engDept.id;
      aidDeptId = aidDept.id;
      emptyDeptId = emptyDept.id;

      // 2. Employees (4 active/non-archived in ENG including admin/mgr/dev/peer + 1 archived in ENG + 1 active in AID)
      const [adminEmp, mgrEmp, devEmp, peerEmp, aidEmp, archivedEmp] =
        await testDb
          .insert(schema.employees)
          .values([
            {
              employeeCode: 'KS-1001',
              fullName: 'Aarav Admin',
              email: 'aarav.admin@example.com',
              departmentId: engDeptId,
              designation: 'VP Engineering',
              joiningDate: '2022-01-10',
              employmentStatus: 'active',
              weeklyCapacityHours: 40,
            },
            {
              employeeCode: 'KS-1002',
              fullName: 'Maya Manager',
              email: 'maya.manager@example.com',
              departmentId: engDeptId,
              designation: 'Engineering Manager',
              joiningDate: '2023-03-15',
              employmentStatus: 'active',
              weeklyCapacityHours: 40,
            },
            {
              employeeCode: 'KS-1003',
              fullName: 'Kabir Developer',
              email: 'kabir.dev@example.com',
              departmentId: engDeptId,
              designation: 'Backend Engineer',
              joiningDate: '2024-05-01',
              employmentStatus: 'active',
              weeklyCapacityHours: 40,
            },
            {
              employeeCode: 'KS-1004',
              fullName: 'Ananya SRE',
              email: 'ananya.sre@example.com',
              departmentId: engDeptId,
              designation: 'Site Reliability Engineer',
              joiningDate: '2024-06-01',
              employmentStatus: 'active',
              weeklyCapacityHours: 40,
            },
            {
              employeeCode: 'KS-1005',
              fullName: 'Zoya Analyst',
              email: 'zoya.analyst@example.com',
              departmentId: aidDeptId,
              designation: 'Data Analyst',
              joiningDate: '2024-08-12',
              employmentStatus: 'active',
              weeklyCapacityHours: 40,
            },
            {
              employeeCode: 'KS-1006',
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
      managerEmpId = mgrEmp.id;
      engDevEmpId = devEmp.id;
      engPeerEmpId = peerEmp.id;
      aidEmpId = aidEmp.id;
      archivedEngEmpId = archivedEmp.id;

      // Seed historical task/check-in/follow-up for archived employee to verify exclusion & 409 guards
      await testDb.insert(schema.workloadTasks).values({
        employeeId: archivedEngEmpId,
        title: 'Archived Legacy Task',
        projectArea: 'Legacy',
        estimatedHours: '30.0',
        priority: 'high',
        status: 'in_progress',
        dueDate: '2025-01-01',
      });
      await testDb.insert(schema.workloadCheckins).values({
        employeeId: archivedEngEmpId,
        weekStartDate: '2026-11-23',
        regularHours: '40.0',
        overtimeHours: '10.0',
        energyLevel: 1,
        note: null,
        privacyLevel: 'aggregate_only',
      });
      await testDb.insert(schema.workloadFollowups).values({
        employeeId: archivedEngEmpId,
        actionType: 'recovery_time',
        notes: 'Historical follow-up before archive',
        status: 'planned',
      });

      // Bootstrap Admin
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
          employeeId: managerEmpId,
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
          email: 'ananya.sre@example.com',
          fullName: 'Ananya SRE',
          passwordHash: empHash,
          role: 'employee',
          employeeId: engPeerEmpId,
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
      managerCookie = mgrLogin.headers['set-cookie'][0].split(';')[0];

      const empLogin = await request(app).post('/api/auth/login').send({
        email: 'kabir.dev@example.com',
        password: 'EmployeePass#2026!',
      });
      employeeCookie = empLogin.headers['set-cookie'][0].split(';')[0];

      const peerLogin = await request(app).post('/api/auth/login').send({
        email: 'ananya.sre@example.com',
        password: 'EmployeePass#2026!',
      });
      engPeerCookie = peerLogin.headers['set-cookie'][0].split(';')[0];

      const aidLogin = await request(app).post('/api/auth/login').send({
        email: 'zoya.analyst@example.com',
        password: 'EmployeePass#2026!',
      });
      aidEmpCookie = aidLogin.headers['set-cookie'][0].split(';')[0];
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

    it('manages workload tasks CRUD with search/filter/pagination, status-only employee updates, RBAC, and archived/recognition guards', async () => {
      // Employee cannot create tasks -> 403
      const empCreate = await request(app)
        .post('/api/tasks')
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: engDevEmpId,
          title: 'Self Assigned Task',
          estimatedHours: 8,
        });
      expect(empCreate.status).toBe(403);

      // Manager cannot create task for AID employee (cross-dept) -> 403
      const mgrCrossCreate = await request(app)
        .post('/api/tasks')
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: aidEmpId,
          title: 'Cross Dept Task',
          estimatedHours: 10,
        });
      expect(mgrCrossCreate.status).toBe(403);

      // Cannot assign task to archived employee -> 409
      const archivedCreate = await request(app)
        .post('/api/tasks')
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: archivedEngEmpId,
          title: 'Archived Task Attempt',
          estimatedHours: 8,
        });
      expect(archivedCreate.status).toBe(409);

      // Validation error on negative/zero hours
      const badHours = await request(app)
        .post('/api/tasks')
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: engDevEmpId,
          title: 'Zero Hours Task',
          estimatedHours: 0,
        });
      expect(badHours.status).toBe(400);

      // Manager creates two tasks for Kabir (28h + 18h = 46h -> overallocated > 40h, one overdue)
      const t1Res = await request(app)
        .post('/api/tasks')
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: engDevEmpId,
          title: 'API Rate Limiter Hardening',
          projectArea: 'Security',
          estimatedHours: 28,
          priority: 'critical',
          status: 'in_progress',
          dueDate: '2025-02-01', // overdue
        });
      expect(t1Res.status).toBe(201);
      const t1Id = t1Res.body.task.id;

      const t2Res = await request(app)
        .post('/api/tasks')
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: engDevEmpId,
          title: 'Connection Pool Telemetry',
          projectArea: 'Observability',
          estimatedHours: 18,
          priority: 'high',
          status: 'assigned',
          dueDate: '2027-06-01',
        });
      expect(t2Res.status).toBe(201);
      const t2Id = t2Res.body.task.id;

      // Admin creates a task for AID employee (Zoya)
      const aidTaskRes = await request(app)
        .post('/api/tasks')
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: aidEmpId,
          title: 'Cohort Retention Model',
          projectArea: 'Analytics',
          estimatedHours: 24,
          priority: 'medium',
          status: 'in_progress',
          dueDate: '2027-05-01',
        });
      expect(aidTaskRes.status).toBe(201);
      const aidTaskId = aidTaskRes.body.task.id;

      // Search + overdueOnly filtering
      const overdueRes = await request(app)
        .get('/api/tasks?overdueOnly=true&search=Rate')
        .set('Cookie', employeeCookie);
      expect(overdueRes.status).toBe(200);
      expect(overdueRes.body.items).toHaveLength(1);
      expect(overdueRes.body.items[0].id).toBe(t1Id);
      expect(overdueRes.body.items[0].isOverdue).toBe(true);

      // Employee IDOR attempts on Zoya's task -> 403
      const empIdorGet = await request(app)
        .get(`/api/tasks/${aidTaskId}`)
        .set('Cookie', employeeCookie);
      expect(empIdorGet.status).toBe(403);

      const empIdorList = await request(app)
        .get(`/api/tasks?employeeId=${aidEmpId}`)
        .set('Cookie', employeeCookie);
      expect(empIdorList.status).toBe(403);

      // Manager cross-dept IDOR on Zoya's task -> 403
      const mgrIdorGet = await request(app)
        .get(`/api/tasks/${aidTaskId}`)
        .set('Cookie', managerCookie);
      expect(mgrIdorGet.status).toBe(403);

      const mgrIdorPatch = await request(app)
        .patch(`/api/tasks/${aidTaskId}`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ status: 'completed' });
      expect(mgrIdorPatch.status).toBe(403);

      // Employee can update ONLY status on own task; modifying title/hours/priority/employeeId -> 403
      const empBlockedTitle = await request(app)
        .patch(`/api/tasks/${t2Id}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ title: 'Changed by employee' });
      expect(empBlockedTitle.status).toBe(403);

      const empBlockedHours = await request(app)
        .patch(`/api/tasks/${t2Id}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ estimatedHours: 1 });
      expect(empBlockedHours.status).toBe(403);

      const empStatusUpdate = await request(app)
        .patch(`/api/tasks/${t2Id}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ status: 'in_progress' });
      expect(empStatusUpdate.status).toBe(200);
      expect(empStatusUpdate.body.task.status).toBe('in_progress');

      // Manager cannot reassign task out of ENG department -> 403
      const mgrCrossReassign = await request(app)
        .patch(`/api/tasks/${t2Id}`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ employeeId: aidEmpId });
      expect(mgrCrossReassign.status).toBe(403);

      // Employee cannot delete tasks -> 403
      const empDel = await request(app)
        .delete(`/api/tasks/${t2Id}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest');
      expect(empDel.status).toBe(403);

      // Task referenced by recognition cannot be deleted -> 409; unreferenced task can be deleted
      const tempTaskRes = await request(app)
        .post('/api/tasks')
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: engPeerEmpId,
          title: 'Temporary Cleanup Script',
          estimatedHours: 4,
          priority: 'low',
        });
      expect(tempTaskRes.status).toBe(201);
      const tempTaskId = tempTaskRes.body.task.id;

      await testDb.insert(schema.recognitions).values({
        recipientEmployeeId: engDevEmpId,
        category: 'technical_craft',
        title: 'Security Hardening Recognition',
        message: 'Great rate limiter work.',
        relatedTaskId: t1Id,
        moderationStatus: 'approved',
      });

      const delLinked = await request(app)
        .delete(`/api/tasks/${t1Id}`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest');
      expect(delLinked.status).toBe(409);

      const delClean = await request(app)
        .delete(`/api/tasks/${tempTaskId}`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest');
      expect(delClean.status).toBe(200);
      expect(delClean.body.deleted).toBe(true);
    });

    it('enforces voluntary check-in ownership, strict aggregate_only redaction across all endpoints, and zero sensitive data in audit logs', async () => {
      // Cannot submit check-in on behalf of another employee -> 403
      const submitForOther = await request(app)
        .post('/api/workload/checkins')
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: engPeerEmpId,
          weekStartDate: '2026-11-23',
          regularHours: 40,
          overtimeHours: 2,
          energyLevel: 4,
          privacyLevel: 'aggregate_only',
        });
      expect(submitForOther.status).toBe(403);

      // Kabir submits private aggregate_only check-in for week 2026-11-23
      const kabirCiRes = await request(app)
        .post('/api/workload/checkins')
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          weekStartDate: '2026-11-23',
          regularHours: 40,
          overtimeHours: 8,
          energyLevel: 2,
          note: 'Private exhaustion reflection — secret personal note',
          privacyLevel: 'aggregate_only',
        });
      expect(kabirCiRes.status).toBe(201);
      const kabirCiId = kabirCiRes.body.checkin.id;

      // Duplicate check-in for same week -> 409
      const dupWeek = await request(app)
        .post('/api/workload/checkins')
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          weekStartDate: '2026-11-23',
          regularHours: 40,
          overtimeHours: 0,
          energyLevel: 3,
        });
      expect(dupWeek.status).toBe(409);

      // Owner can read own unredacted check-in (list, detail, and summary)
      const ownerDetail = await request(app)
        .get(`/api/workload/checkins/${kabirCiId}`)
        .set('Cookie', employeeCookie);
      expect(ownerDetail.status).toBe(200);
      expect(ownerDetail.body.checkin.energyLevel).toBe(2);
      expect(ownerDetail.body.checkin.note).toBe(
        'Private exhaustion reflection — secret personal note'
      );
      expect(ownerDetail.body.checkin.privacyRedacted).toBe(false);

      // Manager & Admin MUST receive redacted fields (energyLevel=null, note=null, employeeCode/Name=null) on list, detail, and summary
      const mgrDetail = await request(app)
        .get(`/api/workload/checkins/${kabirCiId}`)
        .set('Cookie', managerCookie);
      expect(mgrDetail.status).toBe(200);
      expect(mgrDetail.body.checkin.energyLevel).toBeNull();
      expect(mgrDetail.body.checkin.note).toBeNull();
      expect(mgrDetail.body.checkin.employeeCode).toBeNull();
      expect(mgrDetail.body.checkin.employeeName).toBeNull();
      expect(mgrDetail.body.checkin.privacyRedacted).toBe(true);

      const adminList = await request(app)
        .get(`/api/workload/checkins?employeeId=${engDevEmpId}`)
        .set('Cookie', adminCookie);
      expect(adminList.status).toBe(200);
      expect(adminList.body.items[0].energyLevel).toBeNull();
      expect(adminList.body.items[0].note).toBeNull();
      expect(adminList.body.items[0].privacyRedacted).toBe(true);

      const mgrEmpSummary = await request(app)
        .get(`/api/employees/${engDevEmpId}/workload/summary`)
        .set('Cookie', managerCookie);
      expect(mgrEmpSummary.status).toBe(200);
      expect(mgrEmpSummary.body.checkins[0].energyLevel).toBeNull();
      expect(mgrEmpSummary.body.checkins[0].note).toBeNull();
      // Must NOT infer single-employee energyLevel in checkinSummary when only aggregate_only exists
      expect(mgrEmpSummary.body.checkinSummary.averageEnergyLevel).toBeNull();

      // Manager & Admin cannot PATCH an employee's check-in -> 403
      const mgrPatchCi = await request(app)
        .patch(`/api/workload/checkins/${kabirCiId}`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ privacyLevel: 'manager_visible' });
      expect(mgrPatchCi.status).toBe(403);

      // Another employee cannot read Kabir's check-in -> 403
      const peerIdorCi = await request(app)
        .get(`/api/workload/checkins/${kabirCiId}`)
        .set('Cookie', engPeerCookie);
      expect(peerIdorCi.status).toBe(403);

      // Owner can update own check-in (e.g. adjust overtimeHours and note)
      const ownerPatch = await request(app)
        .patch(`/api/workload/checkins/${kabirCiId}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ overtimeHours: 6, note: 'Updated private note value' });
      expect(ownerPatch.status).toBe(200);
      expect(ownerPatch.body.checkin.overtimeHours).toBe(6);

      // Verify zero energyLevel numbers or private notes appear anywhere in audit_logs
      const checkinLogs = await testDb
        .select()
        .from(schema.auditLogs)
        .where(eq(schema.auditLogs.entityType, 'workload_checkin'));
      expect(checkinLogs.length).toBeGreaterThanOrEqual(2);
      const serialized = JSON.stringify(checkinLogs);
      expect(serialized).not.toContain('secret personal note');
      expect(serialized).not.toContain('Updated private note value');
      expect(serialized).not.toContain('"energyLevel"');
    });

    it('suppresses aggregate check-in statistics below 3 distinct non-archived employees, excludes archived employees, and enforces analytics RBAC', async () => {
      // Currently ENG has:
      // - Kabir (active) check-in for 2026-11-23 (aggregate_only, energy=2, reg=40, ot=6)
      // - Archived KS-1006 check-in for 2026-11-23 (MUST BE EXCLUDED)
      // Add Maya (manager, active, manager_visible) for 2026-11-23 -> still only 2 distinct active ENG employees!
      const mgrCi = await request(app)
        .post('/api/workload/checkins')
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          weekStartDate: '2026-11-23',
          regularHours: 40,
          overtimeHours: 3,
          energyLevel: 4,
          note: 'Sprint coordination week',
          privacyLevel: 'manager_visible',
        });
      expect(mgrCi.status).toBe(201);

      // Employee blocked from dept/org workload analytics -> 403
      const empAnalytics = await request(app)
        .get('/api/analytics/workload')
        .set('Cookie', employeeCookie);
      expect(empAnalytics.status).toBe(403);

      const empDeptAnalysis = await request(app)
        .get(`/api/departments/${engDeptId}/workload/analysis`)
        .set('Cookie', employeeCookie);
      expect(empDeptAnalysis.status).toBe(403);

      // Manager blocked from AID department analysis -> 403
      const mgrCrossAnalysis = await request(app)
        .get(`/api/departments/${aidDeptId}/workload/analysis`)
        .set('Cookie', managerCookie);
      expect(mgrCrossAnalysis.status).toBe(403);

      // ENG currently has only 2 distinct active contributors (archived excluded!) -> MUST BE SUPPRESSED
      const suppressedEngAnalysis = await request(app)
        .get(`/api/departments/${engDeptId}/workload/analysis`)
        .set('Cookie', managerCookie);
      expect(suppressedEngAnalysis.status).toBe(200);
      expect(suppressedEngAnalysis.body.activeWorkforceCount).toBe(4); // Aarav, Maya, Kabir, Ananya (archived KS-1006 excluded)
      expect(suppressedEngAnalysis.body.checkInAggregates.suppressed).toBe(true);
      expect(
        suppressedEngAnalysis.body.checkInAggregates.averageEnergyLevel
      ).toBeNull();
      expect(
        suppressedEngAnalysis.body.checkInAggregates.weeklyTrends
      ).toEqual([]);

      // Add 3rd distinct active ENG contributor (Ananya SRE) for 2026-11-23 -> threshold >= 3 met!
      const peerCi = await request(app)
        .post('/api/workload/checkins')
        .set('Cookie', engPeerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          weekStartDate: '2026-11-23',
          regularHours: 38,
          overtimeHours: 0,
          energyLevel: 4,
          privacyLevel: 'aggregate_only',
        });
      expect(peerCi.status).toBe(201);

      // Also add a check-in by Kabir alone for week 2026-11-30 (1 contributor in that week bucket!)
      const kabirNextWeek = await request(app)
        .post('/api/workload/checkins')
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          weekStartDate: '2026-11-30',
          regularHours: 40,
          overtimeHours: 2,
          energyLevel: 3,
          privacyLevel: 'aggregate_only',
        });
      expect(kabirNextWeek.status).toBe(201);

      // Now ENG overall has 3 distinct active contributors:
      // 4 check-ins across 3 contributors: energy = (2 + 4 + 4 + 3) / 4 = 3.25
      // Week 2026-11-23 has 3 contributors -> unsuppressed; Week 2026-11-30 has 1 contributor -> week bucket suppressed!
      const activeEngAnalysis = await request(app)
        .get(`/api/departments/${engDeptId}/workload/analysis`)
        .set('Cookie', managerCookie);
      expect(activeEngAnalysis.status).toBe(200);
      expect(activeEngAnalysis.body.checkInAggregates.suppressed).toBe(false);
      expect(
        activeEngAnalysis.body.checkInAggregates.contributorCount
      ).toBe(3);
      expect(
        activeEngAnalysis.body.checkInAggregates.averageEnergyLevel
      ).toBe(3.25);

      const week1 = activeEngAnalysis.body.checkInAggregates.weeklyTrends.find(
        (w: { weekStartDate: string }) => w.weekStartDate === '2026-11-23'
      );
      const week2 = activeEngAnalysis.body.checkInAggregates.weeklyTrends.find(
        (w: { weekStartDate: string }) => w.weekStartDate === '2026-11-30'
      );
      expect(week1.suppressed).toBe(false);
      expect(week2.suppressed).toBe(true);
      expect(week2.averageEnergyLevel).toBeNull();

      // Verify NO contributor identities or notes leak in aggregate response
      const serializedAnalytics = JSON.stringify(
        activeEngAnalysis.body.checkInAggregates
      );
      expect(serializedAnalytics).not.toContain('secret personal note');
      expect(serializedAnalytics).not.toContain('Sprint coordination week');
      expect(serializedAnalytics).not.toContain('Kabir');

      // Verify task utilization & archived exclusion:
      // Kabir has 28h + 18h = 46h active out of 40h -> 115.0% (overallocated); archived 30h excluded
      expect(activeEngAnalysis.body.activeAssignedHours).toBe(46);
      expect(activeEngAnalysis.body.overallocatedCount).toBe(1);
      expect(activeEngAnalysis.body.overdueTaskCount).toBe(1);

      // Zero-headcount department division-by-zero safety
      const zeroAnalysis = await request(app)
        .get(`/api/departments/${emptyDeptId}/workload/analysis`)
        .set('Cookie', adminCookie);
      expect(zeroAnalysis.status).toBe(200);
      expect(zeroAnalysis.body.activeWorkforceCount).toBe(0);
      expect(zeroAnalysis.body.utilizationPct).toBe(0);
      expect(zeroAnalysis.body.checkInAggregates.suppressed).toBe(true);

      // Org-wide analytics overview for admin
      const orgOverview = await request(app)
        .get('/api/analytics/workload')
        .set('Cookie', adminCookie);
      expect(orgOverview.status).toBe(200);
      expect(orgOverview.body.scope).toBe('organization');
      expect(orgOverview.body.summary.activeWorkforceCount).toBe(5); // 4 ENG + 1 AID (archived excluded)
    });

    it('manages workload follow-ups with department scope, archived guards, and strips internal manager notes for employees', async () => {
      // Employee cannot create or update follow-ups -> 403
      const empCreateFu = await request(app)
        .post('/api/workload/followups')
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: engDevEmpId,
          actionType: 'task_rebalance',
          notes: 'Employee trying to create followup',
        });
      expect(empCreateFu.status).toBe(403);

      // Cross-department manager blocked -> 403
      const mgrCrossFu = await request(app)
        .post('/api/workload/followups')
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: aidEmpId,
          actionType: 'checkin_meeting',
          notes: 'Out of dept followup',
        });
      expect(mgrCrossFu.status).toBe(403);

      // Archived employee follow-up blocked -> 409
      const archivedFu = await request(app)
        .post('/api/workload/followups')
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: archivedEngEmpId,
          actionType: 'scope_adjustment',
          notes: 'Should fail on archived employee',
        });
      expect(archivedFu.status).toBe(409);

      // Manager creates follow-up for Kabir with internal manager-only notes
      const mgrCreateFu = await request(app)
        .post('/api/workload/followups')
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: engDevEmpId,
          actionType: 'task_rebalance',
          notes: 'INTERNAL MANAGER NOTE: Reassign telemetry task next sprint.',
        });
      expect(mgrCreateFu.status).toBe(201);
      const fuId = mgrCreateFu.body.followup.id;
      expect(mgrCreateFu.body.followup.resolvedAt).toBeNull();

      // Manager completes follow-up -> resolvedAt populated automatically
      const mgrPatchFu = await request(app)
        .patch(`/api/workload/followups/${fuId}`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ status: 'completed' });
      expect(mgrPatchFu.status).toBe(200);
      expect(mgrPatchFu.body.followup.resolvedAt).not.toBeNull();

      // Manager sees full notes; Employee sees status/actionType WITHOUT notes or managerUserId
      const mgrListFu = await request(app)
        .get(`/api/workload/followups?employeeId=${engDevEmpId}`)
        .set('Cookie', managerCookie);
      expect(mgrListFu.status).toBe(200);
      expect(mgrListFu.body.items[0].notes).toContain('INTERNAL MANAGER NOTE');

      const empListFu = await request(app)
        .get('/api/workload/followups')
        .set('Cookie', employeeCookie);
      expect(empListFu.status).toBe(200);
      expect(empListFu.body.items).toHaveLength(1);
      expect(empListFu.body.items[0].actionType).toBe('task_rebalance');
      expect(empListFu.body.items[0].notes).toBeUndefined();
      expect(empListFu.body.items[0].managerUserId).toBeUndefined();

      // Employee workload summary also strips manager notes
      const empSelfSummary = await request(app)
        .get(`/api/employees/${engDevEmpId}/workload/summary`)
        .set('Cookie', employeeCookie);
      expect(empSelfSummary.status).toBe(200);
      expect(empSelfSummary.body.followups[0].notes).toBeUndefined();

      // Cross-employee summary IDOR -> 403
      const empOtherSummary = await request(app)
        .get(`/api/employees/${aidEmpId}/workload/summary`)
        .set('Cookie', employeeCookie);
      expect(empOtherSummary.status).toBe(403);

      // Rejected request does not append audit records
      const beforeCount = (await testDb.select().from(schema.auditLogs)).length;
      const rejectedPatch = await request(app)
        .patch(`/api/workload/followups/${fuId}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ status: 'planned' });
      expect(rejectedPatch.status).toBe(403);
      const afterCount = (await testDb.select().from(schema.auditLogs)).length;
      expect(afterCount).toBe(beforeCount);

      // Verify workload_task, workload_checkin, workload_followup audit entries exist
      const logs = await testDb.select().from(schema.auditLogs);
      const types = new Set(logs.map((l) => l.entityType));
      expect(types.has('workload_task')).toBe(true);
      expect(types.has('workload_checkin')).toBe(true);
      expect(types.has('workload_followup')).toBe(true);
    });
  }
);
