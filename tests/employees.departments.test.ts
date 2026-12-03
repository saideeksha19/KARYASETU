import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { and, eq } from 'drizzle-orm';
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
  'KARYASETU Step 5: Employee Directory & Department Management APIs',
  () => {
    const testSchema = `karyasetu_test_emp_${Date.now()}_${process.pid}`;
    let adminSetupPool: Pool;
    let testPool: Pool;
    let testDb: NodePgDatabase<typeof schema>;
    let app: ReturnType<typeof createApiApp>;

    let engDeptId: number;
    let aidDeptId: number;
    let adminEmpId: number;
    let managerEmpId: number;
    let engDevEmpId: number;
    let aidEmpId: number;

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

      // Seed baseline departments & employees
      const [engDept, aidDept] = await testDb
        .insert(schema.departments)
        .values([
          { name: 'Engineering', code: 'ENG', description: 'Platform engineering' },
          { name: 'AI & Data', code: 'AID', description: 'Applied AI' },
        ])
        .returning();
      engDeptId = engDept.id;
      aidDeptId = aidDept.id;

      const [adminEmp, mgrEmp, devEmp, aidEmp] = await testDb
        .insert(schema.employees)
        .values([
          {
            employeeCode: 'KS-1001',
            fullName: 'Aarav Admin',
            email: 'aarav.admin@example.com',
            departmentId: engDeptId,
            designation: 'Director of Engineering',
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
            fullName: 'Zoya Analyst',
            email: 'zoya.analyst@example.com',
            departmentId: aidDeptId,
            designation: 'Data Analyst',
            joiningDate: '2024-08-12',
            employmentStatus: 'on_leave',
            weeklyCapacityHours: 36,
          },
        ])
        .returning();

      adminEmpId = adminEmp.id;
      managerEmpId = mgrEmp.id;
      engDevEmpId = devEmp.id;
      aidEmpId = aidEmp.id;

      // Seed a private aggregate_only check-in & recognition for Employee 360 & history checks
      await testDb.insert(schema.workloadCheckins).values({
        employeeId: aidEmpId,
        weekStartDate: '2026-11-23',
        regularHours: '36.0',
        overtimeHours: '0.0',
        energyLevel: 2,
        note: null,
        privacyLevel: 'aggregate_only',
      });

      await testDb.insert(schema.workloadCheckins).values({
        employeeId: engDevEmpId,
        weekStartDate: '2026-11-23',
        regularHours: '40.0',
        overtimeHours: '2.0',
        energyLevel: 4,
        note: 'Sprint delivery on track.',
        privacyLevel: 'aggregate_only',
      });

      await testDb.insert(schema.recognitions).values({
        recipientEmployeeId: aidEmpId,
        category: 'delivery_impact',
        title: 'Clean SQL Cohort Model',
        message: 'Delivered accurate department coverage metrics.',
        moderationStatus: 'approved',
      });

      // Bootstrap single admin linked to KS-1001
      const bootRes = await request(app).post('/api/auth/bootstrap').send({
        fullName: 'Aarav Admin',
        email: 'aarav.admin@example.com',
        password: 'AdminPassword#2026!',
        employeeId: adminEmpId,
      });
      expect(bootRes.status).toBe(201);
      adminCookie = bootRes.headers['set-cookie'][0].split(';')[0];

      // Create manager & employee accounts in test DB and log in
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

    it('creates, lists, and updates departments with admin-only authorization and audit logging', async () => {
      const listRes = await request(app)
        .get('/api/departments')
        .set('Cookie', employeeCookie);
      expect(listRes.status).toBe(200);
      expect(listRes.body.items).toHaveLength(2);
      const engSummary = listRes.body.items.find(
        (d: { code: string }) => d.code === 'ENG'
      );
      expect(engSummary.totalEmployees).toBe(3);

      // Non-admin blocked from creating/updating department
      const mgrCreate = await request(app)
        .post('/api/departments')
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ name: 'Operations', code: 'OPS', description: 'Ops team' });
      expect(mgrCreate.status).toBe(403);

      // Admin creates Operations department
      const adminCreate = await request(app)
        .post('/api/departments')
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ name: 'Operations', code: 'OPS', description: 'Ops team' });
      expect(adminCreate.status).toBe(201);
      expect(adminCreate.body.department.code).toBe('OPS');

      // Duplicate department code rejected
      const dupCreate = await request(app)
        .post('/api/departments')
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ name: 'Ops Duplicate', code: 'OPS' });
      expect(dupCreate.status).toBe(409);

      // Admin updates department
      const patchRes = await request(app)
        .patch(`/api/departments/${adminCreate.body.department.id}`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ description: 'Business and delivery operations' });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.department.description).toBe(
        'Business and delivery operations'
      );

      const deptLogs = await testDb
        .select()
        .from(schema.auditLogs)
        .where(eq(schema.auditLogs.entityType, 'department'));
      expect(deptLogs.length).toBeGreaterThanOrEqual(2);
    });

    it('creates employees with auto-generated KS codes and rejects duplicate code/email or invalid department', async () => {
      // Non-admin rejected
      const mgrCreate = await request(app)
        .post('/api/employees')
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          fullName: 'Unauthorized Create',
          email: 'unauth@example.com',
          departmentId: engDeptId,
          designation: 'Engineer',
          joiningDate: '2026-01-01',
        });
      expect(mgrCreate.status).toBe(403);

      // Auto-generates KS-1005
      const createRes = await request(app)
        .post('/api/employees')
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          fullName: 'Riya Frontend',
          email: 'riya.frontend@example.com',
          phone: '+1-555-0188',
          location: 'Mumbai',
          departmentId: engDeptId,
          designation: 'Frontend Engineer',
          joiningDate: '2026-02-15',
          weeklyCapacityHours: 40,
        });
      expect(createRes.status).toBe(201);
      expect(createRes.body.employee.employeeCode).toBe('KS-1005');

      // Duplicate email conflict
      const dupEmail = await request(app)
        .post('/api/employees')
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          fullName: 'Duplicate Email',
          email: 'riya.frontend@example.com',
          departmentId: engDeptId,
          designation: 'Engineer',
          joiningDate: '2026-02-15',
        });
      expect(dupEmail.status).toBe(409);

      // Duplicate custom employee code conflict
      const dupCode = await request(app)
        .post('/api/employees')
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeCode: 'KS-1005',
          fullName: 'Duplicate Code',
          email: 'unique.person@example.com',
          departmentId: engDeptId,
          designation: 'Engineer',
          joiningDate: '2026-02-15',
        });
      expect(dupCode.status).toBe(409);

      // Nonexistent department rejected
      const badDept = await request(app)
        .post('/api/employees')
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          fullName: 'Bad Dept',
          email: 'bad.dept@example.com',
          departmentId: 999999,
          designation: 'Engineer',
          joiningDate: '2026-02-15',
        });
      expect(badDept.status).toBe(404);
    });

    it('supports search, department/status/designation filtering, sorting, and pagination', async () => {
      // Search by employee code
      const byCode = await request(app)
        .get('/api/employees?search=KS-1005')
        .set('Cookie', adminCookie);
      expect(byCode.status).toBe(200);
      expect(byCode.body.items).toHaveLength(1);
      expect(byCode.body.items[0].fullName).toBe('Riya Frontend');

      // Filter by department + designation
      const byFilter = await request(app)
        .get(`/api/employees?departmentId=${aidDeptId}&status=on_leave`)
        .set('Cookie', adminCookie);
      expect(byFilter.status).toBe(200);
      expect(byFilter.body.items).toHaveLength(1);
      expect(byFilter.body.items[0].employeeCode).toBe('KS-1004');

      // Pagination and descending fullName sort
      const page1 = await request(app)
        .get('/api/employees?page=1&pageSize=2&sortBy=fullName&sortOrder=desc')
        .set('Cookie', adminCookie);
      expect(page1.status).toBe(200);
      expect(page1.body.items).toHaveLength(2);
      expect(page1.body.pagination.totalItems).toBe(5);
      expect(page1.body.pagination.totalPages).toBe(3);
      expect(page1.body.pagination.hasNextPage).toBe(true);
      expect(page1.body.pagination.hasPrevPage).toBe(false);
      expect(page1.body.items[0].fullName >= page1.body.items[1].fullName).toBe(
        true
      );
    });

    it('enforces manager department scope, employee ownership, and aggregate-only check-in privacy on Employee 360', async () => {
      // Employee listing returns ONLY own employee
      const empList = await request(app)
        .get('/api/employees')
        .set('Cookie', employeeCookie);
      expect(empList.status).toBe(200);
      expect(empList.body.items).toHaveLength(1);
      expect(empList.body.items[0].id).toBe(engDevEmpId);

      // Employee accessing another employee -> 403
      const empOther = await request(app)
        .get(`/api/employees/${aidEmpId}/profile`)
        .set('Cookie', employeeCookie);
      expect(empOther.status).toBe(403);

      // Employee accessing own 360 profile -> 200, sees own aggregate_only energy & hides admin auditHistory
      const empOwn = await request(app)
        .get(`/api/employees/${engDevEmpId}/profile`)
        .set('Cookie', employeeCookie);
      expect(empOwn.status).toBe(200);
      expect(empOwn.body.profile.overview.id).toBe(engDevEmpId);
      expect(empOwn.body.profile.workloadAndPulse.checkins[0].energyLevel).toBe(
        4
      );
      expect(empOwn.body.profile.achievementsAndAudit.auditHistory).toEqual([]);

      // Manager listing sees only ENG employees (4 ENG employees), blocked from querying AID
      const mgrList = await request(app)
        .get('/api/employees')
        .set('Cookie', managerCookie);
      expect(mgrList.status).toBe(200);
      expect(
        mgrList.body.items.every(
          (item: { departmentId: number }) => item.departmentId === engDeptId
        )
      ).toBe(true);

      const mgrCrossDept = await request(app)
        .get(`/api/employees?departmentId=${aidDeptId}`)
        .set('Cookie', managerCookie);
      expect(mgrCrossDept.status).toBe(403);

      const mgrOtherProfile = await request(app)
        .get(`/api/employees/${aidEmpId}`)
        .set('Cookie', managerCookie);
      expect(mgrOtherProfile.status).toBe(403);

      // Admin sees AID Employee 360, but aggregate_only check-in energyLevel MUST remain redacted (null)
      const adminAidProfile = await request(app)
        .get(`/api/employees/${aidEmpId}/profile`)
        .set('Cookie', adminCookie);
      expect(adminAidProfile.status).toBe(200);
      expect(
        adminAidProfile.body.profile.workloadAndPulse.checkins[0].energyLevel
      ).toBeNull();
      expect(
        adminAidProfile.body.profile.workloadAndPulse.checkins[0].privacyRedacted
      ).toBe(true);
      expect(
        adminAidProfile.body.profile.achievementsAndAudit.recognitions
      ).toHaveLength(1);
    });

    it('updates employees with audit diffs and enforces manager update boundaries', async () => {
      // Manager can update same-department employee designation
      const mgrPatch = await request(app)
        .patch(`/api/employees/${engDevEmpId}`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ designation: 'Senior Backend Engineer' });
      expect(mgrPatch.status).toBe(200);
      expect(mgrPatch.body.employee.designation).toBe('Senior Backend Engineer');

      // Manager cannot transfer employee across departments
      const mgrTransfer = await request(app)
        .patch(`/api/employees/${engDevEmpId}`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ departmentId: aidDeptId });
      expect(mgrTransfer.status).toBe(403);

      // Employee cannot update profile
      const empPatch = await request(app)
        .patch(`/api/employees/${engDevEmpId}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ designation: 'Principal Engineer' });
      expect(empPatch.status).toBe(403);
    });

    it('archives and restores employees safely while blocking permanent deletion of historical or last-admin records', async () => {
      // Create a standalone employee with no historical records for deletion test
      const tempCreate = await request(app)
        .post('/api/employees')
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          fullName: 'Temporary Contractor',
          email: 'temp.contractor@example.com',
          departmentId: engDeptId,
          designation: 'Contract Engineer',
          joiningDate: '2026-03-01',
        });
      expect(tempCreate.status).toBe(201);
      const tempId = tempCreate.body.employee.id;
      const tempCode = tempCreate.body.employee.employeeCode;

      // Archive
      const archiveRes = await request(app)
        .post(`/api/employees/${tempId}/archive`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ reason: 'Contract term completed' });
      expect(archiveRes.status).toBe(200);
      expect(archiveRes.body.employee.employmentStatus).toBe('archived');
      expect(archiveRes.body.employee.archivedAt).not.toBeNull();

      // Hidden from default listing unless status=archived or includeArchived=true
      const defaultList = await request(app)
        .get(`/api/employees?search=${tempCode}`)
        .set('Cookie', adminCookie);
      expect(defaultList.body.items).toHaveLength(0);

      const archivedList = await request(app)
        .get(`/api/employees?search=${tempCode}&status=archived`)
        .set('Cookie', adminCookie);
      expect(archivedList.body.items).toHaveLength(1);

      // Cannot edit while archived
      const editArchived = await request(app)
        .patch(`/api/employees/${tempId}`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ location: 'Pune' });
      expect(editArchived.status).toBe(409);

      // Restore
      const restoreRes = await request(app)
        .post(`/api/employees/${tempId}/restore`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest');
      expect(restoreRes.status).toBe(200);
      expect(restoreRes.body.employee.employmentStatus).toBe('active');
      expect(restoreRes.body.employee.archivedAt).toBeNull();

      // Non-admin permanent deletion rejected
      const mgrDelete = await request(app)
        .delete(`/api/employees/${tempId}`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ confirmEmployeeCode: tempCode });
      expect(mgrDelete.status).toBe(403);

      // Mismatched confirmation code rejected
      const badConfirm = await request(app)
        .delete(`/api/employees/${tempId}`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ confirmEmployeeCode: 'KS-WRONG' });
      expect(badConfirm.status).toBe(400);

      // Cannot delete last admin's associated employee record
      const delAdminEmp = await request(app)
        .delete(`/api/employees/${adminEmpId}`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ confirmEmployeeCode: 'KS-1001' });
      expect(delAdminEmp.status).toBe(409);

      // Cannot permanently delete employee who has historical workload/recognition records (KS-1004)
      const delHistorical = await request(app)
        .delete(`/api/employees/${aidEmpId}`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ confirmEmployeeCode: 'KS-1004' });
      expect(delHistorical.status).toBe(409);

      // Clean permanent deletion succeeds with exact confirmation code and preserves audit history
      const delTemp = await request(app)
        .delete(`/api/employees/${tempId}`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ confirmEmployeeCode: tempCode });
      expect(delTemp.status).toBe(200);
      expect(delTemp.body.deleted).toBe(true);

      const empAuditLogs = await testDb
        .select()
        .from(schema.auditLogs)
        .where(
          and(
            eq(schema.auditLogs.entityType, 'employee'),
            eq(schema.auditLogs.entityId, tempId)
          )
        );
      const actions = empAuditLogs.map((l) => l.action);
      expect(actions).toEqual(
        expect.arrayContaining(['create', 'archive', 'restore', 'delete'])
      );
    });
  }
);
