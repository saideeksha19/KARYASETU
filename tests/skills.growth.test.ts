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
  'KARYASETU Step 6: Skills Intelligence and Growth Plans APIs',
  () => {
    const testSchema = `karyasetu_test_skills_${Date.now()}_${process.pid}`;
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
    let aidEmpId: number;
    let archivedEngEmpId: number;

    let tsSkillId: number;
    let sqlSkillId: number;
    let designSkillId: number;
    let oppId: number;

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

      // 1. Departments (including an empty 0-employee department for division-by-zero checks)
      const [engDept, aidDept, emptyDept] = await testDb
        .insert(schema.departments)
        .values([
          { name: 'Engineering', code: 'ENG', description: 'Platform engineering' },
          { name: 'AI & Data', code: 'AID', description: 'Applied AI' },
          { name: 'Research Lab', code: 'LAB', description: 'Zero headcount unit' },
        ])
        .returning();
      engDeptId = engDept.id;
      aidDeptId = aidDept.id;
      emptyDeptId = emptyDept.id;

      // 2. Employees (including one archived ENG employee)
      const [adminEmp, mgrEmp, devEmp, aidEmp, archivedEmp] = await testDb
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
            fullName: 'Zoya Analyst',
            email: 'zoya.analyst@example.com',
            departmentId: aidDeptId,
            designation: 'Data Analyst',
            joiningDate: '2024-08-12',
            employmentStatus: 'active',
            weeklyCapacityHours: 40,
          },
          {
            employeeCode: 'KS-1005',
            fullName: 'Former Specialist',
            email: 'former.eng@example.com',
            departmentId: engDeptId,
            designation: 'Principal Engineer',
            joiningDate: '2021-02-01',
            employmentStatus: 'archived',
            archivedAt: new Date(),
            weeklyCapacityHours: 40,
          },
        ])
        .returning();

      adminEmpId = adminEmp.id;
      managerEmpId = mgrEmp.id;
      engDevEmpId = devEmp.id;
      aidEmpId = aidEmp.id;
      archivedEngEmpId = archivedEmp.id;

      // 3. Initial Skills Catalogue + Opportunity
      const [tsSkill, sqlSkill, designSkill] = await testDb
        .insert(schema.skillsCatalog)
        .values([
          {
            name: 'TypeScript',
            category: 'Engineering',
            description: 'Strictly typed backend and frontend applications.',
          },
          {
            name: 'PostgreSQL',
            category: 'Data',
            description: 'Relational data modeling and query optimization.',
          },
          {
            name: 'Figma Systems',
            category: 'Design',
            description: 'Design system architecture and tokens.',
          },
        ])
        .returning();
      tsSkillId = tsSkill.id;
      sqlSkillId = sqlSkill.id;
      designSkillId = designSkill.id;

      // Assign TypeScript (5) to the archived ENG employee to verify exclusion from analytics
      await testDb.insert(schema.employeeSkills).values({
        employeeId: archivedEngEmpId,
        skillId: tsSkillId,
        proficiencyLevel: 5,
        yearsExperience: '8.0',
      });

      const [opp] = await testDb
        .insert(schema.internalOpportunities)
        .values({
          title: 'Core Ledger Query Optimization Lead',
          opportunityType: 'project',
          departmentId: engDeptId,
          description: 'Lead database indexing and query tuning initiative.',
          status: 'open',
          weeklyHoursRequired: 8,
        })
        .returning();
      oppId = opp.id;

      // 4. Bootstrap Admin + Create Manager & Employee sessions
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

    it('manages skills catalogue CRUD with search/filter/pagination, duplicate checks, and admin-only writes', async () => {
      // List with search & category filter
      const searchRes = await request(app)
        .get('/api/skills?search=Type&category=Engineering&sortBy=name&sortOrder=asc')
        .set('Cookie', employeeCookie);
      expect(searchRes.status).toBe(200);
      expect(searchRes.body.items).toHaveLength(1);
      expect(searchRes.body.items[0].name).toBe('TypeScript');
      // Archived employee must NOT inflate activeEmployeeCount
      expect(searchRes.body.items[0].activeEmployeeCount).toBe(0);

      // Non-admin cannot create or update skill
      const mgrCreate = await request(app)
        .post('/api/skills')
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ name: 'Docker', category: 'Operations' });
      expect(mgrCreate.status).toBe(403);

      // Admin creates a new skill
      const createRes = await request(app)
        .post('/api/skills')
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          name: 'Kubernetes',
          category: 'Operations',
          description: 'Container orchestration',
        });
      expect(createRes.status).toBe(201);
      const k8sId = createRes.body.skill.id;

      // Case-insensitive duplicate blocked
      const dupRes = await request(app)
        .post('/api/skills')
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ name: 'kubernetes', category: 'Operations' });
      expect(dupRes.status).toBe(409);

      // Admin updates skill
      const patchRes = await request(app)
        .patch(`/api/skills/${k8sId}`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ description: 'Production Kubernetes operations' });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.skill.description).toBe(
        'Production Kubernetes operations'
      );

      // Detail endpoint scopes assignments properly
      const detailRes = await request(app)
        .get(`/api/skills/${tsSkillId}`)
        .set('Cookie', adminCookie);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.assignments).toHaveLength(0); // archived emp excluded
    });

    it('assigns, updates, and removes employee skills with validation, archived guard, and RBAC scope', async () => {
      // Proficiency bounds validation (0 or 6 rejected)
      const invalidProf = await request(app)
        .post(`/api/employees/${engDevEmpId}/skills`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ skillId: tsSkillId, proficiencyLevel: 6, yearsExperience: 2 });
      expect(invalidProf.status).toBe(400);

      // Employee assigns own skill
      const selfAssign = await request(app)
        .post(`/api/employees/${engDevEmpId}/skills`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ skillId: tsSkillId, proficiencyLevel: 4, yearsExperience: 3.5 });
      expect(selfAssign.status).toBe(201);
      expect(selfAssign.body.employeeSkill.proficiencyLevel).toBe(4);

      // Duplicate assignment rejected
      const dupAssign = await request(app)
        .post(`/api/employees/${engDevEmpId}/skills`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ skillId: tsSkillId, proficiencyLevel: 5 });
      expect(dupAssign.status).toBe(409);

      // Employee cannot assign/read another employee's skills
      const empCrossRead = await request(app)
        .get(`/api/employees/${aidEmpId}/skills`)
        .set('Cookie', employeeCookie);
      expect(empCrossRead.status).toBe(403);

      const empCrossWrite = await request(app)
        .post(`/api/employees/${aidEmpId}/skills`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ skillId: sqlSkillId, proficiencyLevel: 3 });
      expect(empCrossWrite.status).toBe(403);

      // Manager cannot modify or view AID employee skills (out of ENG scope)
      const mgrCrossWrite = await request(app)
        .post(`/api/employees/${aidEmpId}/skills`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ skillId: sqlSkillId, proficiencyLevel: 3 });
      expect(mgrCrossWrite.status).toBe(403);

      // Manager updates same-department employee skill
      const mgrUpdate = await request(app)
        .patch(`/api/employees/${engDevEmpId}/skills/${tsSkillId}`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ proficiencyLevel: 5, yearsExperience: 4 });
      expect(mgrUpdate.status).toBe(200);
      expect(mgrUpdate.body.employeeSkill.proficiencyLevel).toBe(5);

      // Assign temporary skill and remove it
      const assignDesign = await request(app)
        .post(`/api/employees/${engDevEmpId}/skills`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ skillId: designSkillId, proficiencyLevel: 2 });
      expect(assignDesign.status).toBe(201);

      const removeDesign = await request(app)
        .delete(`/api/employees/${engDevEmpId}/skills/${designSkillId}`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest');
      expect(removeDesign.status).toBe(200);
      expect(removeDesign.body.deleted).toBe(true);

      // Archived employee skill modification blocked
      const archivedWrite = await request(app)
        .post(`/api/employees/${archivedEngEmpId}/skills`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ skillId: sqlSkillId, proficiencyLevel: 3 });
      expect(archivedWrite.status).toBe(409);

      // Admin assigns PostgreSQL level 2 to Kabir, TypeScript level 4 to Maya, and PostgreSQL level 4 to Zoya (AID)
      await request(app)
        .post(`/api/employees/${engDevEmpId}/skills`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ skillId: sqlSkillId, proficiencyLevel: 2, yearsExperience: 1 });

      await request(app)
        .post(`/api/employees/${managerEmpId}/skills`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ skillId: tsSkillId, proficiencyLevel: 4, yearsExperience: 5 });

      await request(app)
        .post(`/api/employees/${aidEmpId}/skills`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ skillId: sqlSkillId, proficiencyLevel: 4, yearsExperience: 3 });
    });

    it('manages department skill targets with admin-only writes, validation, and duplicate checks', async () => {
      // Non-admin blocked from creating target
      const mgrTargetCreate = await request(app)
        .post(`/api/departments/${engDeptId}/skill-targets`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ skillId: tsSkillId, targetProficiency: 4, targetCoveragePct: 80 });
      expect(mgrTargetCreate.status).toBe(403);

      // Validation check: coverage > 100 rejected
      const badCoverage = await request(app)
        .post(`/api/departments/${engDeptId}/skill-targets`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ skillId: tsSkillId, targetProficiency: 4, targetCoveragePct: 120 });
      expect(badCoverage.status).toBe(400);

      // Create ENG targets: TypeScript (target 4, 80%) and PostgreSQL (target 4, 75%)
      const tsTarget = await request(app)
        .post(`/api/departments/${engDeptId}/skill-targets`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ skillId: tsSkillId, targetProficiency: 4, targetCoveragePct: 80 });
      expect(tsTarget.status).toBe(201);

      const sqlTarget = await request(app)
        .post(`/api/departments/${engDeptId}/skill-targets`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ skillId: sqlSkillId, targetProficiency: 4, targetCoveragePct: 75 });
      expect(sqlTarget.status).toBe(201);

      // Duplicate target blocked
      const dupTarget = await request(app)
        .post(`/api/departments/${engDeptId}/skill-targets`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ skillId: tsSkillId, targetProficiency: 3, targetCoveragePct: 50 });
      expect(dupTarget.status).toBe(409);

      // Target on empty department for division-by-zero test
      const labTarget = await request(app)
        .post(`/api/departments/${emptyDeptId}/skill-targets`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ skillId: tsSkillId, targetProficiency: 4, targetCoveragePct: 50 });
      expect(labTarget.status).toBe(201);

      // Update ENG PostgreSQL target coverage to 80%
      const patchTarget = await request(app)
        .patch(`/api/departments/${engDeptId}/skill-targets/${sqlSkillId}`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ targetCoveragePct: 80 });
      expect(patchTarget.status).toBe(200);
      expect(patchTarget.body.target.targetCoveragePct).toBe(80);

      // Manager can list own department targets, blocked from AID targets
      const mgrOwnTargets = await request(app)
        .get(`/api/departments/${engDeptId}/skill-targets`)
        .set('Cookie', managerCookie);
      expect(mgrOwnTargets.status).toBe(200);
      expect(mgrOwnTargets.body.items).toHaveLength(2);

      const mgrOtherTargets = await request(app)
        .get(`/api/departments/${aidDeptId}/skill-targets`)
        .set('Cookie', managerCookie);
      expect(mgrOtherTargets.status).toBe(403);
    });

    it('computes skills intelligence analytics accurately, excludes archived employees, handles 0-headcount safely, and enforces RBAC', async () => {
      // Employee cannot view org-wide or department analytics
      const empAnalytics = await request(app)
        .get('/api/analytics/skills')
        .set('Cookie', employeeCookie);
      expect(empAnalytics.status).toBe(403);

      const empDeptAnalysis = await request(app)
        .get(`/api/departments/${engDeptId}/skills/analysis`)
        .set('Cookie', employeeCookie);
      expect(empDeptAnalysis.status).toBe(403);

      // Manager scoped to ENG department only
      const mgrCrossDeptAnalysis = await request(app)
        .get(`/api/departments/${aidDeptId}/skills/analysis`)
        .set('Cookie', managerCookie);
      expect(mgrCrossDeptAnalysis.status).toBe(403);

      const mgrOverview = await request(app)
        .get('/api/analytics/skills')
        .set('Cookie', managerCookie);
      expect(mgrOverview.status).toBe(200);
      expect(mgrOverview.body.scope).toBe('department');
      expect(mgrOverview.body.summary.activeWorkforceCount).toBe(3); // Aarav, Maya, Kabir (archived excluded)
      expect(mgrOverview.body.departmentCoverage).toHaveLength(1);

      // Admin overview covers all 3 departments (ENG: 3 active, AID: 1 active, LAB: 0 active)
      const adminOverview = await request(app)
        .get('/api/analytics/skills')
        .set('Cookie', adminCookie);
      expect(adminOverview.status).toBe(200);
      expect(adminOverview.body.scope).toBe('organization');
      expect(adminOverview.body.summary.activeWorkforceCount).toBe(4);
      expect(adminOverview.body.formulas.archivedEmployeesExcluded).toBe(true);

      // ENG department analysis:
      // 3 active employees: Aarav (no TS/SQL), Maya (TS=4), Kabir (TS=5, SQL=2). Archived KS-1005 excluded!
      // TS: 2/3 employees -> coveragePct = 66.7, meeting >=4 -> 2/3 = 66.7, avgProficiency = 4.5, target=80% -> coverageGapPct = 13.3
      // SQL: 1/3 employees -> coveragePct = 33.3, meeting >=4 -> 0/3 = 0, avgProficiency = 2, proficiencyGap = 2, coverageGapPct = 80
      const engAnalysis = await request(app)
        .get(`/api/departments/${engDeptId}/skills/analysis`)
        .set('Cookie', managerCookie);
      expect(engAnalysis.status).toBe(200);
      expect(engAnalysis.body.activeWorkforceCount).toBe(3);

      const sqlGap = engAnalysis.body.targetGaps.find(
        (g: { skillId: number }) => g.skillId === sqlSkillId
      );
      expect(sqlGap.employeesWithSkillCount).toBe(1);
      expect(sqlGap.employeesMeetingTargetCount).toBe(0);
      expect(sqlGap.averageProficiency).toBe(2);
      expect(sqlGap.proficiencyGap).toBe(2);
      expect(sqlGap.coveragePct).toBe(33.3);
      expect(sqlGap.targetMetCoveragePct).toBe(0);
      expect(sqlGap.coverageGapPct).toBe(80);

      const tsGap = engAnalysis.body.targetGaps.find(
        (g: { skillId: number }) => g.skillId === tsSkillId
      );
      expect(tsGap.employeesWithSkillCount).toBe(2);
      expect(tsGap.averageProficiency).toBe(4.5);
      expect(tsGap.proficiencyGap).toBe(0);
      expect(tsGap.targetMetCoveragePct).toBe(66.7);
      expect(tsGap.coverageGapPct).toBe(13.3);

      // Zero-headcount department safety (no NaN, 0 coverage)
      const emptyAnalysis = await request(app)
        .get(`/api/departments/${emptyDeptId}/skills/analysis`)
        .set('Cookie', adminCookie);
      expect(emptyAnalysis.status).toBe(200);
      expect(emptyAnalysis.body.activeWorkforceCount).toBe(0);
      expect(emptyAnalysis.body.targetGaps[0].coveragePct).toBe(0);
      expect(emptyAnalysis.body.targetGaps[0].averageProficiency).toBe(0);
      expect(emptyAnalysis.body.targetGaps[0].coverageGapPct).toBe(50);

      // Employee skill gaps endpoint (Kabir has SQL level 2 vs ENG target 4 -> gap of 2; TS level 5 >= 4 -> met)
      const kabirGaps = await request(app)
        .get(`/api/employees/${engDevEmpId}/skills/gaps`)
        .set('Cookie', employeeCookie);
      expect(kabirGaps.status).toBe(200);
      expect(kabirGaps.body.gaps).toHaveLength(1);
      expect(kabirGaps.body.gaps[0].skillId).toBe(sqlSkillId);
      expect(kabirGaps.body.gaps[0].proficiencyGap).toBe(2);
      expect(kabirGaps.body.metTargets).toHaveLength(1);
      expect(kabirGaps.body.metTargets[0].skillId).toBe(tsSkillId);
    });

    it('creates and updates development goals from skill gaps/opportunities, enforces strict progressPct & status rules, and auto-recalculates milestone progress', async () => {
      // 1. Reject client-submitted arbitrary progressPct
      const fakeProgressCreate = await request(app)
        .post('/api/goals')
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: engDevEmpId,
          title: 'Fake Progress Goal',
          progressPct: 100,
        });
      expect(fakeProgressCreate.status).toBe(400);

      // 2. Employee cannot create a goal for another employee
      const crossEmpGoal = await request(app)
        .post('/api/goals')
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: aidEmpId,
          title: 'Cross Employee Goal',
        });
      expect(crossEmpGoal.status).toBe(403);

      // 3. Create goal from skill gap + sourceOpportunityId with 2 milestones (0 completed -> progress 0, status not_started)
      const createGoalRes = await request(app)
        .post('/api/goals')
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: engDevEmpId,
          targetSkillId: sqlSkillId,
          sourceOpportunityId: oppId,
          fromSkillGap: true,
          title: 'Master PostgreSQL Indexing & Query Plans',
          description: 'Close ENG PostgreSQL proficiency gap and support ledger tuning.',
          dueDate: '2026-12-31',
          milestones: [
            { title: 'Complete EXPLAIN ANALYZE workshop', isCompleted: false },
            { title: 'Optimize 3 slow ledger queries', isCompleted: false },
          ],
        });
      expect(createGoalRes.status).toBe(201);
      const goal = createGoalRes.body.goal;
      expect(goal.progressPct).toBe(0);
      expect(goal.status).toBe('not_started');
      expect(goal.targetSkillId).toBe(sqlSkillId);
      expect(goal.sourceOpportunityId).toBe(oppId);
      expect(goal.recommendationReason).toContain('PostgreSQL');
      expect(goal.recommendationReason).toContain('Core Ledger Query Optimization Lead');
      expect(goal.milestones).toHaveLength(2);

      const ms1Id = goal.milestones[0].id;
      const ms2Id = goal.milestones[1].id;

      // 4. Reject invalid manual progressPct patch and invalid completed status while milestones incomplete
      const patchFakeProgress = await request(app)
        .patch(`/api/goals/${goal.id}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ progressPct: 90 });
      expect(patchFakeProgress.status).toBe(400);

      const prematureComplete = await request(app)
        .patch(`/api/goals/${goal.id}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ status: 'completed' });
      expect(prematureComplete.status).toBe(400);

      // 5. Complete milestone 1 -> automatic recalculation sets progressPct=50 and status='in_progress'
      const completeMs1 = await request(app)
        .patch(`/api/goals/${goal.id}/milestones/${ms1Id}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ isCompleted: true });
      expect(completeMs1.status).toBe(200);
      expect(completeMs1.body.goalProgressPct).toBe(50);
      expect(completeMs1.body.goalStatus).toBe('in_progress');
      expect(completeMs1.body.milestone.completedAt).not.toBeNull();

      // Cannot revert to not_started while 1 milestone is completed
      const invalidRevert = await request(app)
        .patch(`/api/goals/${goal.id}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ status: 'not_started' });
      expect(invalidRevert.status).toBe(400);

      // 6. Complete milestone 2 -> automatic recalculation sets progressPct=100 and status='completed'
      const completeMs2 = await request(app)
        .patch(`/api/goals/${goal.id}/milestones/${ms2Id}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ isCompleted: true });
      expect(completeMs2.status).toBe(200);
      expect(completeMs2.body.goalProgressPct).toBe(100);
      expect(completeMs2.body.goalStatus).toBe('completed');

      // Disallow completed -> not_started direct transition
      const completedToNotStarted = await request(app)
        .patch(`/api/goals/${goal.id}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ status: 'not_started' });
      expect(completedToNotStarted.status).toBe(400);

      // 7. Add a 3rd incomplete milestone -> goal automatically drops to 67% and reverts to in_progress
      const addMs3 = await request(app)
        .post(`/api/goals/${goal.id}/milestones`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ title: 'Document indexing playbook' });
      expect(addMs3.status).toBe(201);
      expect(addMs3.body.goalProgressPct).toBe(67);
      expect(addMs3.body.goalStatus).toBe('in_progress');
      const ms3Id = addMs3.body.milestone.id;

      // 8. Employee cannot delete milestones (403); Manager can delete milestone -> recalculates back to 100% completed
      const empDeleteMs = await request(app)
        .delete(`/api/goals/${goal.id}/milestones/${ms3Id}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest');
      expect(empDeleteMs.status).toBe(403);

      const mgrDeleteMs = await request(app)
        .delete(`/api/goals/${goal.id}/milestones/${ms3Id}`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest');
      expect(mgrDeleteMs.status).toBe(200);
      expect(mgrDeleteMs.body.goalProgressPct).toBe(100);
      expect(mgrDeleteMs.body.goalStatus).toBe('completed');

      // 9. Goal without milestones supports manual completion
      const standaloneGoalRes = await request(app)
        .post('/api/goals')
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: aidEmpId,
          title: 'Shadow Staff Data Architect',
          description: 'No sub-milestones required',
        });
      expect(standaloneGoalRes.status).toBe(201);
      const standaloneId = standaloneGoalRes.body.goal.id;

      const completeStandalone = await request(app)
        .patch(`/api/goals/${standaloneId}`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ status: 'completed' });
      expect(completeStandalone.status).toBe(200);
      expect(completeStandalone.body.goal.progressPct).toBe(100);

      // Manager in ENG cannot list or access AID employee's goal
      const mgrGetAidGoal = await request(app)
        .get(`/api/goals/${standaloneId}`)
        .set('Cookie', managerCookie);
      expect(mgrGetAidGoal.status).toBe(403);

      const mgrListFilteredAid = await request(app)
        .get(`/api/goals?employeeId=${aidEmpId}`)
        .set('Cookie', managerCookie);
      expect(mgrListFilteredAid.status).toBe(403);

      // Employee goals list only returns own goals
      const empGoals = await request(app)
        .get('/api/goals')
        .set('Cookie', employeeCookie);
      expect(empGoals.status).toBe(200);
      expect(
        empGoals.body.items.every(
          (g: { employeeId: number }) => g.employeeId === engDevEmpId
        )
      ).toBe(true);
    });

    it('records append-only audit logs for skills, targets, goals, and milestones', async () => {
      const logs = await testDb.select().from(schema.auditLogs);
      const entityTypes = new Set(logs.map((l) => l.entityType));

      expect(entityTypes.has('skill')).toBe(true);
      expect(entityTypes.has('employee_skill')).toBe(true);
      expect(entityTypes.has('department_skill_target')).toBe(true);
      expect(entityTypes.has('goal')).toBe(true);
      expect(entityTypes.has('milestone')).toBe(true);

      const serialized = JSON.stringify(logs);
      expect(serialized).not.toContain('passwordHash');
      expect(serialized).not.toContain('AdminPassword#2026!');

      // Verify goal audit log exists specifically
      const goalLogs = await testDb
        .select()
        .from(schema.auditLogs)
        .where(eq(schema.auditLogs.entityType, 'goal'));
      expect(goalLogs.length).toBeGreaterThanOrEqual(2);
    });

    it('blocks all goal and milestone mutations for archived employees while preserving authorized read access', async () => {
      // Seed an existing historical goal and milestone for archived employee KS-1005
      const [archivedGoal] = await testDb
        .insert(schema.developmentGoals)
        .values({
          employeeId: archivedEngEmpId,
          targetSkillId: sqlSkillId,
          title: 'Archived Historical Goal',
          description: 'Created before employee archive',
          status: 'in_progress',
          progressPct: 0,
        })
        .returning();

      const [archivedMs] = await testDb
        .insert(schema.learningMilestones)
        .values({
          goalId: archivedGoal.id,
          title: 'Archived Historical Milestone',
          isCompleted: false,
          sortOrder: 1,
        })
        .returning();

      // Creating a new goal for archived employee -> 409
      const createArchivedGoal = await request(app)
        .post('/api/goals')
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: archivedEngEmpId,
          title: 'New Goal For Archived Employee',
        });
      expect(createArchivedGoal.status).toBe(409);

      // Updating existing goal for archived employee -> 409
      const patchArchivedGoal = await request(app)
        .patch(`/api/goals/${archivedGoal.id}`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ status: 'paused' });
      expect(patchArchivedGoal.status).toBe(409);

      // Adding milestone for archived employee -> 409
      const createArchivedMs = await request(app)
        .post(`/api/goals/${archivedGoal.id}/milestones`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ title: 'Should Be Blocked' });
      expect(createArchivedMs.status).toBe(409);

      // Updating milestone for archived employee -> 409
      const patchArchivedMs = await request(app)
        .patch(`/api/goals/${archivedGoal.id}/milestones/${archivedMs.id}`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ isCompleted: true });
      expect(patchArchivedMs.status).toBe(409);

      // Deleting milestone for archived employee -> 409
      const deleteArchivedMs = await request(app)
        .delete(`/api/goals/${archivedGoal.id}/milestones/${archivedMs.id}`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest');
      expect(deleteArchivedMs.status).toBe(409);

      // Authorized admin/same-dept manager can still read the archived goal & milestones
      const readArchivedGoal = await request(app)
        .get(`/api/goals/${archivedGoal.id}`)
        .set('Cookie', managerCookie);
      expect(readArchivedGoal.status).toBe(200);
      expect(readArchivedGoal.body.goal.milestones).toHaveLength(1);
    });

    it('prevents employee URL-IDOR across skill gaps, goals, milestones, and skill mutations', async () => {
      // Create a goal with milestone for Zoya (AID) via admin
      const aidGoalRes = await request(app)
        .post('/api/goals')
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: aidEmpId,
          title: 'AID SQL Mastery Plan',
          milestones: [{ title: 'Complete tuning lab', isCompleted: false }],
        });
      expect(aidGoalRes.status).toBe(201);
      const aidGoalId = aidGoalRes.body.goal.id;
      const aidMsId = aidGoalRes.body.goal.milestones[0].id;

      // Employee (Kabir) cannot access Zoya's skill gaps
      const idorGaps = await request(app)
        .get(`/api/employees/${aidEmpId}/skills/gaps`)
        .set('Cookie', employeeCookie);
      expect(idorGaps.status).toBe(403);

      // Employee cannot patch or delete Zoya's skill assignment
      const idorSkillPatch = await request(app)
        .patch(`/api/employees/${aidEmpId}/skills/${sqlSkillId}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ proficiencyLevel: 1 });
      expect(idorSkillPatch.status).toBe(403);

      const idorSkillDelete = await request(app)
        .delete(`/api/employees/${aidEmpId}/skills/${sqlSkillId}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest');
      expect(idorSkillDelete.status).toBe(403);

      // Employee cannot GET/PATCH another employee's goal
      const idorGoalGet = await request(app)
        .get(`/api/goals/${aidGoalId}`)
        .set('Cookie', employeeCookie);
      expect(idorGoalGet.status).toBe(403);

      const idorGoalPatch = await request(app)
        .patch(`/api/goals/${aidGoalId}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ status: 'paused' });
      expect(idorGoalPatch.status).toBe(403);

      // Employee cannot GET/POST/PATCH another employee's milestones
      const idorMsGet = await request(app)
        .get(`/api/goals/${aidGoalId}/milestones`)
        .set('Cookie', employeeCookie);
      expect(idorMsGet.status).toBe(403);

      const idorMsPost = await request(app)
        .post(`/api/goals/${aidGoalId}/milestones`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ title: 'Injected milestone' });
      expect(idorMsPost.status).toBe(403);

      const idorMsPatch = await request(app)
        .patch(`/api/goals/${aidGoalId}/milestones/${aidMsId}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ isCompleted: true });
      expect(idorMsPatch.status).toBe(403);

      // Manager in ENG also blocked from cross-department AID goal PATCH and milestone POST/PATCH/DELETE
      const mgrCrossGoalPatch = await request(app)
        .patch(`/api/goals/${aidGoalId}`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ title: 'Cross-dept hijack' });
      expect(mgrCrossGoalPatch.status).toBe(403);

      const mgrCrossMsPost = await request(app)
        .post(`/api/goals/${aidGoalId}/milestones`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ title: 'Cross-dept ms' });
      expect(mgrCrossMsPost.status).toBe(403);

      const mgrCrossMsPatch = await request(app)
        .patch(`/api/goals/${aidGoalId}/milestones/${aidMsId}`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ isCompleted: true });
      expect(mgrCrossMsPatch.status).toBe(403);

      const mgrCrossMsDelete = await request(app)
        .delete(`/api/goals/${aidGoalId}/milestones/${aidMsId}`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest');
      expect(mgrCrossMsDelete.status).toBe(403);
    });

    it('enforces employee field restrictions, status transition consistency, concurrent milestone locking, and audit log integrity on rejections', async () => {
      // Manager creates a development goal for Kabir
      const mgrGoalRes = await request(app)
        .post('/api/goals')
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: engDevEmpId,
          targetSkillId: sqlSkillId,
          title: 'Manager-Assigned SQL Reliability Goal',
          description: 'Improve backup and failover readiness.',
          dueDate: '2026-12-20',
          milestones: [
            { title: 'Run failover drill', isCompleted: false, sortOrder: 1 },
            { title: 'Verify PITR restore', isCompleted: false, sortOrder: 2 },
          ],
        });
      expect(mgrGoalRes.status).toBe(201);
      const goalId = mgrGoalRes.body.goal.id;
      const ms1Id = mgrGoalRes.body.goal.milestones[0].id;
      const ms2Id = mgrGoalRes.body.goal.milestones[1].id;

      const auditBeforeRejections = await testDb
        .select()
        .from(schema.auditLogs);

      // 1. Employee cannot change manager-created goal metadata
      const empEditTitle = await request(app)
        .patch(`/api/goals/${goalId}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ title: 'Rewritten by employee' });
      expect(empEditTitle.status).toBe(403);

      const empEditSkill = await request(app)
        .patch(`/api/goals/${goalId}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ targetSkillId: tsSkillId, dueDate: '2027-06-01' });
      expect(empEditSkill.status).toBe(403);

      // Employee cannot submit protected fields like employeeId or progressPct
      const empReassign = await request(app)
        .patch(`/api/goals/${goalId}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ employeeId: aidEmpId });
      expect(empReassign.status).toBe(400);

      // 2. Employee cannot change protected milestone metadata (title, sortOrder)
      const empEditMsTitle = await request(app)
        .patch(`/api/goals/${goalId}/milestones/${ms1Id}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ title: 'Renamed milestone' });
      expect(empEditMsTitle.status).toBe(403);

      const empEditMsOrder = await request(app)
        .patch(`/api/goals/${goalId}/milestones/${ms1Id}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ sortOrder: 99 });
      expect(empEditMsOrder.status).toBe(403);

      // 3. Employee cannot create pre-completed milestones via POST /goals or POST /milestones
      const empPreCompletedGoal = await request(app)
        .post('/api/goals')
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: engDevEmpId,
          title: 'Attempted Fake 100% Goal',
          milestones: [{ title: 'Fake done', isCompleted: true }],
        });
      expect(empPreCompletedGoal.status).toBe(403);

      const empPreCompletedMs = await request(app)
        .post(`/api/goals/${goalId}/milestones`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ title: 'Fake pre-completed step', isCompleted: true });
      expect(empPreCompletedMs.status).toBe(403);

      // Confirm rejected operations appended ZERO audit entries
      const auditAfterRejections = await testDb.select().from(schema.auditLogs);
      expect(auditAfterRejections).toHaveLength(auditBeforeRejections.length);

      // 4. Legitimate employee self-service progress updates still work
      const empPauseGoal = await request(app)
        .patch(`/api/goals/${goalId}`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ status: 'paused' });
      expect(empPauseGoal.status).toBe(200);
      expect(empPauseGoal.body.goal.status).toBe('paused');

      // Concurrent milestone completions serialize safely via FOR UPDATE and compute exact 100%
      const [c1, c2] = await Promise.all([
        request(app)
          .patch(`/api/goals/${goalId}/milestones/${ms1Id}`)
          .set('Cookie', employeeCookie)
          .set('X-Requested-With', 'XMLHttpRequest')
          .send({ isCompleted: true, notes: 'Failover verified in staging' }),
        request(app)
          .patch(`/api/goals/${goalId}/milestones/${ms2Id}`)
          .set('Cookie', employeeCookie)
          .set('X-Requested-With', 'XMLHttpRequest')
          .send({ isCompleted: true, notes: 'PITR tested to RPO 1m' }),
      ]);
      expect(c1.status).toBe(200);
      expect(c2.status).toBe(200);

      const finalGoalRes = await request(app)
        .get(`/api/goals/${goalId}`)
        .set('Cookie', employeeCookie);
      expect(finalGoalRes.status).toBe(200);
      expect(finalGoalRes.body.goal.progressPct).toBe(100);
      expect(finalGoalRes.body.goal.status).toBe('completed');

      // 5. Status consistency: reject completed -> paused and completed -> in_progress when all milestones remain completed
      const completedToPaused = await request(app)
        .patch(`/api/goals/${goalId}`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ status: 'paused' });
      expect(completedToPaused.status).toBe(400);

      const completedToInProgress = await request(app)
        .patch(`/api/goals/${goalId}`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ status: 'in_progress' });
      expect(completedToInProgress.status).toBe(400);

      // Manager can legitimately update goal metadata
      const mgrUpdateMeta = await request(app)
        .patch(`/api/goals/${goalId}`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ dueDate: '2026-12-25' });
      expect(mgrUpdateMeta.status).toBe(200);
      expect(mgrUpdateMeta.body.goal.dueDate).toBe('2026-12-25');

      // Successful operations appended new audit entries
      const auditAfterSuccess = await testDb.select().from(schema.auditLogs);
      expect(auditAfterSuccess.length).toBeGreaterThan(
        auditAfterRejections.length
      );
    });
  }
);
