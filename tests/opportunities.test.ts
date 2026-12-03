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
  'KARYASETU Step 8: Opportunity Matcher Backend APIs',
  () => {
    const testSchema = `karyasetu_test_opp_${Date.now()}_${process.pid}`;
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
    let overloadedEmpId: number;
    let archivedEmpId: number;

    let pythonSkillId: number;
    let tsSkillId: number;
    let pgSkillId: number;
    let nlpSkillId: number;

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

      // 2. Skills catalog
      const [py, ts, pgSkill, nlp] = await testDb
        .insert(schema.skillsCatalog)
        .values([
          { name: 'Python', category: 'Engineering', description: 'Python services & ML' },
          { name: 'TypeScript', category: 'Engineering', description: 'Typed Node & React' },
          { name: 'PostgreSQL', category: 'Engineering', description: 'Relational SQL & tuning' },
          { name: 'NLP', category: 'Data', description: 'Language & embedding pipelines' },
        ])
        .returning();
      pythonSkillId = py.id;
      tsSkillId = ts.id;
      pgSkillId = pgSkill.id;
      nlpSkillId = nlp.id;

      // 3. Employees
      const [adminEmp, mgrEmp, devEmp, aidEmp, overloadedEmp, archivedEmp] =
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
              fullName: 'Zoya Analyst',
              email: 'zoya.analyst@example.com',
              departmentId: aidDeptId,
              designation: 'ML Engineer',
              joiningDate: '2024-08-12',
              employmentStatus: 'active',
              weeklyCapacityHours: 40,
            },
            {
              employeeCode: 'KS-1005',
              fullName: 'Rohan Overloaded',
              email: 'rohan.overloaded@example.com',
              departmentId: engDeptId,
              designation: 'Staff Engineer',
              joiningDate: '2023-01-10',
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
      engMgrEmpId = mgrEmp.id;
      engDevEmpId = devEmp.id;
      aidEmpId = aidEmp.id;
      overloadedEmpId = overloadedEmp.id;
      archivedEmpId = archivedEmp.id;

      // 4. Employee Skills
      // Kabir: TypeScript 4/4 (matched), PostgreSQL 2/4 (below required), missing Python & NLP
      await testDb.insert(schema.employeeSkills).values([
        {
          employeeId: engDevEmpId,
          skillId: tsSkillId,
          proficiencyLevel: 4,
          yearsExperience: '3.0',
        },
        {
          employeeId: engDevEmpId,
          skillId: pgSkillId,
          proficiencyLevel: 2,
          yearsExperience: '1.5',
        },
        // Zoya (AID): Python 5, NLP 4
        {
          employeeId: aidEmpId,
          skillId: pythonSkillId,
          proficiencyLevel: 5,
          yearsExperience: '4.0',
        },
        {
          employeeId: aidEmpId,
          skillId: nlpSkillId,
          proficiencyLevel: 4,
          yearsExperience: '3.0',
        },
        // Rohan (ENG): TypeScript 5, PostgreSQL 5 (great skills, but overloaded on workload tasks)
        {
          employeeId: overloadedEmpId,
          skillId: tsSkillId,
          proficiencyLevel: 5,
          yearsExperience: '5.0',
        },
        {
          employeeId: overloadedEmpId,
          skillId: pgSkillId,
          proficiencyLevel: 5,
          yearsExperience: '5.0',
        },
        // Archived employee skills
        {
          employeeId: archivedEmpId,
          skillId: tsSkillId,
          proficiencyLevel: 5,
          yearsExperience: '5.0',
        },
      ]);

      // 5. Workload Tasks (non-completed vs completed)
      // Kabir: 15h active task + 20h completed task (only 15h active counts -> 25h free)
      // Rohan: 42h active task (0h free -> overloaded)
      await testDb.insert(schema.workloadTasks).values([
        {
          employeeId: engDevEmpId,
          title: 'Active API Maintenance',
          projectArea: 'Core',
          estimatedHours: '15.0',
          priority: 'medium',
          status: 'in_progress',
        },
        {
          employeeId: engDevEmpId,
          title: 'Completed Legacy Migration',
          projectArea: 'Core',
          estimatedHours: '20.0',
          priority: 'low',
          status: 'completed',
        },
        {
          employeeId: overloadedEmpId,
          title: 'Heavy Platform Re-architecture',
          projectArea: 'Infra',
          estimatedHours: '42.0',
          priority: 'critical',
          status: 'in_progress',
        },
      ]);

      // 6. Seed private workload check-in & internal manager follow-up to prove matcher NEVER leaks them
      await testDb.insert(schema.workloadCheckins).values({
        employeeId: engDevEmpId,
        weekStartDate: '2026-11-23',
        regularHours: '40.0',
        overtimeHours: '12.0',
        energyLevel: 1,
        note: 'ULTRA_SECRET_CHECKIN_BURNOUT_NOTE',
        privacyLevel: 'aggregate_only',
      });
      await testDb.insert(schema.workloadFollowups).values({
        employeeId: engDevEmpId,
        actionType: 'recovery_time',
        notes: 'INTERNAL_MANAGER_FOLLOWUP_CONFIDENTIAL',
        status: 'planned',
      });

      // 7. Users & Auth sessions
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
      managerCookie = mgrLogin.headers['set-cookie'][0].split(';')[0];

      const empLogin = await request(app).post('/api/auth/login').send({
        email: 'kabir.dev@example.com',
        password: 'EmployeePass#2026!',
      });
      employeeCookie = empLogin.headers['set-cookie'][0].split(';')[0];

      const aidLogin = await request(app).post('/api/auth/login').send({
        email: 'zoya.analyst@example.com',
        password: 'EmployeePass#2026!',
      });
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

    it('manages opportunities CRUD with search/filter/pagination, skill requirements, RBAC, and cross-department guards', async () => {
      // Employee cannot create opportunities -> 403
      const empCreate = await request(app)
        .post('/api/opportunities')
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          title: 'Unauthorized Opp',
          opportunityType: 'project',
          departmentId: engDeptId,
          description: 'Employees cannot create internal opportunities.',
          weeklyHoursRequired: 8,
        });
      expect(empCreate.status).toBe(403);

      // Manager cannot create opportunity in another department (AID) -> 403
      const mgrCrossCreate = await request(app)
        .post('/api/opportunities')
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          title: 'Cross-Dept AI Project',
          opportunityType: 'project',
          departmentId: aidDeptId,
          description: 'Should fail because manager belongs to ENG.',
          weeklyHoursRequired: 10,
        });
      expect(mgrCrossCreate.status).toBe(403);

      // Duplicate skillIds in create payload -> 400 validation error
      const dupSkillsCreate = await request(app)
        .post('/api/opportunities')
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          title: 'Duplicate Skill Opp',
          opportunityType: 'project',
          departmentId: engDeptId,
          description: 'Contains duplicate skillIds which must be rejected.',
          weeklyHoursRequired: 10,
          skills: [
            { skillId: tsSkillId, minProficiency: 4, requirementType: 'required' },
            { skillId: tsSkillId, minProficiency: 3, requirementType: 'preferred' },
          ],
        });
      expect(dupSkillsCreate.status).toBe(400);

      // Manager creates ENG open opportunity with required + preferred skills
      const engOppRes = await request(app)
        .post('/api/opportunities')
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          title: 'Backend API Modernisation',
          opportunityType: 'project',
          departmentId: engDeptId,
          description: 'Modernise transactional PostgreSQL and TypeScript REST APIs.',
          weeklyHoursRequired: 10,
          startDate: '2026-12-10',
          status: 'open',
          skills: [
            { skillId: tsSkillId, minProficiency: 4, requirementType: 'required' },
            { skillId: pgSkillId, minProficiency: 4, requirementType: 'required' },
            { skillId: pythonSkillId, minProficiency: 3, requirementType: 'preferred' },
          ],
        });
      expect(engOppRes.status).toBe(201);
      expect(engOppRes.body.opportunity.skills).toHaveLength(3);
      const engOppId = engOppRes.body.opportunity.id;

      // Admin creates open AID opportunity and closed AID opportunity
      const aidOppRes = await request(app)
        .post('/api/opportunities')
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          title: 'Applied NLP Benchmark',
          opportunityType: 'role',
          departmentId: aidDeptId,
          description: 'Lead multi-label NLP pipeline benchmarking in Python.',
          weeklyHoursRequired: 12,
          status: 'open',
          skills: [
            { skillId: pythonSkillId, minProficiency: 4, requirementType: 'required' },
            { skillId: nlpSkillId, minProficiency: 3, requirementType: 'required' },
          ],
        });
      expect(aidOppRes.status).toBe(201);
      const aidOppId = aidOppRes.body.opportunity.id;

      const closedOppRes = await request(app)
        .post('/api/opportunities')
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          title: 'Closed Archive Project',
          opportunityType: 'mentorship',
          departmentId: aidDeptId,
          description: 'Already completed mentorship cohort.',
          weeklyHoursRequired: 4,
          status: 'closed',
          skills: [],
        });
      expect(closedOppRes.status).toBe(201);
      const closedOppId = closedOppRes.body.opportunity.id;

      // Manager cannot update AID opportunity or transfer ENG opportunity to AID -> 403
      const mgrCrossPatch = await request(app)
        .patch(`/api/opportunities/${aidOppId}`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ weeklyHoursRequired: 20 });
      expect(mgrCrossPatch.status).toBe(403);

      const mgrCrossTransfer = await request(app)
        .patch(`/api/opportunities/${engOppId}`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ departmentId: aidDeptId });
      expect(mgrCrossTransfer.status).toBe(403);

      // Manager cannot access closed AID opportunity detail or query closed AID opportunities -> 403
      const mgrClosedDetail = await request(app)
        .get(`/api/opportunities/${closedOppId}`)
        .set('Cookie', managerCookie);
      expect(mgrClosedDetail.status).toBe(403);

      const mgrCrossClosedList = await request(app)
        .get(`/api/opportunities?departmentId=${aidDeptId}&status=closed`)
        .set('Cookie', managerCookie);
      expect(mgrCrossClosedList.status).toBe(403);

      // Employee can browse open opportunities with search, filter, pagination; blocked from closed -> 403
      const empSearch = await request(app)
        .get('/api/opportunities?search=Modernisation&opportunityType=project&page=1&pageSize=5')
        .set('Cookie', employeeCookie);
      expect(empSearch.status).toBe(200);
      expect(empSearch.body.items).toHaveLength(1);
      expect(empSearch.body.items[0].id).toBe(engOppId);
      expect(empSearch.body.pagination.totalItems).toBe(1);

      const empBrowseOpen = await request(app)
        .get('/api/opportunities')
        .set('Cookie', employeeCookie);
      expect(empBrowseOpen.status).toBe(200);
      expect(empBrowseOpen.body.items.every((o: { status: string }) => o.status === 'open')).toBe(true);

      const empClosedDetail = await request(app)
        .get(`/api/opportunities/${closedOppId}`)
        .set('Cookie', employeeCookie);
      expect(empClosedDetail.status).toBe(403);

      const empClosedQuery = await request(app)
        .get('/api/opportunities?status=closed')
        .set('Cookie', employeeCookie);
      expect(empClosedQuery.status).toBe(403);

      // Skill filter works
      const skillFilter = await request(app)
        .get(`/api/opportunities?skillId=${nlpSkillId}`)
        .set('Cookie', adminCookie);
      expect(skillFilter.status).toBe(200);
      expect(skillFilter.body.items).toHaveLength(1);
      expect(skillFilter.body.items[0].id).toBe(aidOppId);
    });

    it('computes deterministic explainable matches with proportional weight redistribution, exclusions, RBAC/IDOR guards, and zero private check-in leaks', async () => {
      // Create an open zero-skill mentorship opportunity to test fallback 100% workload weight redistribution
      const zeroSkillOppRes = await request(app)
        .post('/api/opportunities')
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          title: 'General Shadowing Cohort',
          opportunityType: 'mentorship',
          departmentId: engDeptId,
          description: 'Shadow engineering leads with no prior skill prerequisites.',
          weeklyHoursRequired: 5,
          status: 'open',
          skills: [],
        });
      expect(zeroSkillOppRes.status).toBe(201);
      const zeroSkillOppId = zeroSkillOppRes.body.opportunity.id;

      // Employee IDOR prevention -> 403
      const empIdor = await request(app)
        .get(`/api/opportunities/matches?employeeId=${aidEmpId}`)
        .set('Cookie', employeeCookie);
      expect(empIdor.status).toBe(403);

      const empDeptIdor = await request(app)
        .get(`/api/opportunities/matches?departmentId=${aidDeptId}`)
        .set('Cookie', employeeCookie);
      expect(empDeptIdor.status).toBe(403);

      // Manager cross-department matching prevention -> 403
      const mgrCrossDept = await request(app)
        .get(`/api/opportunities/matches?departmentId=${aidDeptId}`)
        .set('Cookie', managerCookie);
      expect(mgrCrossDept.status).toBe(403);

      const mgrCrossEmp = await request(app)
        .get(`/api/opportunities/matches?employeeId=${aidEmpId}`)
        .set('Cookie', managerCookie);
      expect(mgrCrossEmp.status).toBe(403);

      // Archived employee cannot receive matches -> 409
      const archivedMatchAttempt = await request(app)
        .get(`/api/opportunities/matches?employeeId=${archivedEmpId}`)
        .set('Cookie', adminCookie);
      expect(archivedMatchAttempt.status).toBe(409);

      // Org-wide matches exclude archived employee and closed opportunity
      const orgMatchesRes = await request(app)
        .get('/api/opportunities/matches?pageSize=100')
        .set('Cookie', adminCookie);
      expect(orgMatchesRes.status).toBe(200);
      expect(orgMatchesRes.body.scoringFormula.method).toBe(
        'deterministic_rule_based'
      );
      expect(orgMatchesRes.body.scoringFormula.effectiveWeightsPct.skills).toBe(
        87.5
      );
      expect(
        orgMatchesRes.body.scoringFormula.effectiveWeightsPct.workloadSuitability
      ).toBe(12.5);
      expect(
        orgMatchesRes.body.scoringFormula.effectiveWeightsPct.interests
      ).toBe(0);

      const matchedEmpIds = new Set(
        orgMatchesRes.body.items.map(
          (m: { employee: { id: number } }) => m.employee.id
        )
      );
      expect(matchedEmpIds.has(archivedEmpId)).toBe(false);

      const matchedOppStatuses = new Set(
        orgMatchesRes.body.items.map(
          (m: { opportunity: { status: string } }) => m.opportunity.status
        )
      );
      expect(matchedOppStatuses.has('closed')).toBe(false);

      // Verify exact deterministic math for Kabir on "Backend API Modernisation":
      // Skills: TS 4/4 (req weight 2 -> 2.0), PG 2/4 (req weight 2 -> 2 * 0.5 = 1.0), Python 0/3 (pref weight 1 -> 0)
      // Total earned = 3.0 / 5.0 = 60.0 skillScore
      // Workload: 40h capacity - 15h active task = 25h available >= 10h required -> 100 workloadScore (suitable)
      // Combined: 60.0 * 0.875 + 100 * 0.125 = 52.5 + 12.5 = 65.0
      const kabirMatchesRes = await request(app)
        .get('/api/opportunities/matches')
        .set('Cookie', employeeCookie);
      expect(kabirMatchesRes.status).toBe(200);

      const apiModernMatch = kabirMatchesRes.body.items.find(
        (m: { opportunity: { title: string } }) =>
          m.opportunity.title === 'Backend API Modernisation'
      );
      expect(apiModernMatch).toBeDefined();
      expect(apiModernMatch.matchScore).toBe(65);
      expect(apiModernMatch.dimensionBreakdown.skills.effectiveWeightPct).toBe(
        87.5
      );
      expect(apiModernMatch.dimensionBreakdown.skills.score).toBe(60);
      expect(apiModernMatch.dimensionBreakdown.interests.available).toBe(false);
      expect(
        apiModernMatch.dimensionBreakdown.interests.effectiveWeightPct
      ).toBe(0);
      expect(
        apiModernMatch.dimensionBreakdown.workloadSuitability.effectiveWeightPct
      ).toBe(12.5);
      expect(apiModernMatch.dimensionBreakdown.workloadSuitability.score).toBe(
        100
      );

      expect(apiModernMatch.matchedSkills.map((s: { skillName: string }) => s.skillName)).toEqual([
        'TypeScript',
      ]);
      expect(apiModernMatch.belowRequiredSkills.map((s: { skillName: string }) => s.skillName)).toEqual([
        'PostgreSQL',
      ]);
      expect(apiModernMatch.missingSkills.map((s: { skillName: string }) => s.skillName)).toEqual([
        'Python',
      ]);
      expect(apiModernMatch.employeeSkillGaps).toHaveLength(2);
      expect(apiModernMatch.workloadSuitability.status).toBe('suitable');
      expect(apiModernMatch.workloadSuitability.activeAssignedHours).toBe(15);
      expect(apiModernMatch.workloadSuitability.availableCapacityHours).toBe(25);
      expect(apiModernMatch.explanation).toContain('Meets 1 of 2 required skills');
      expect(apiModernMatch.explanation).toContain('PostgreSQL (2/4 required)');
      expect(apiModernMatch.explanation).toContain('Python (0/3 preferred)');
      expect(apiModernMatch.recommendations.length).toBeGreaterThanOrEqual(2);

      // Verify zero-skill opportunity redistributes weight 100% to workload suitability
      const zeroSkillMatch = kabirMatchesRes.body.items.find(
        (m: { opportunity: { id: number } }) =>
          m.opportunity.id === zeroSkillOppId
      );
      expect(zeroSkillMatch).toBeDefined();
      expect(zeroSkillMatch.dimensionBreakdown.skills.available).toBe(false);
      expect(
        zeroSkillMatch.dimensionBreakdown.workloadSuitability.effectiveWeightPct
      ).toBe(100);
      expect(zeroSkillMatch.matchScore).toBe(100);

      // Verify overloaded Rohan gets workloadScore = 0 and overloaded recommendation on Backend API Modernisation
      const rohanMatchRes = await request(app)
        .get(`/api/opportunities/matches?employeeId=${overloadedEmpId}`)
        .set('Cookie', managerCookie);
      expect(rohanMatchRes.status).toBe(200);
      const rohanApiMatch = rohanMatchRes.body.items.find(
        (m: { opportunity: { title: string } }) =>
          m.opportunity.title === 'Backend API Modernisation'
      );
      expect(rohanApiMatch.workloadSuitability.status).toBe('overloaded');
      expect(rohanApiMatch.workloadSuitability.score).toBe(0);
      expect(
        rohanApiMatch.recommendations.some((r: string) =>
          r.includes('utilization')
        )
      ).toBe(true);

      // Ensure private workload check-ins and internal manager follow-ups NEVER leak into match responses
      const serialized = JSON.stringify(orgMatchesRes.body);
      expect(serialized).not.toContain('ULTRA_SECRET_CHECKIN_BURNOUT_NOTE');
      expect(serialized).not.toContain('INTERNAL_MANAGER_FOLLOWUP_CONFIDENTIAL');
    });

    it('converts opportunity skill gaps into development goals transactionally with duplicate prevention, RBAC, rollback, and safe audit logging', async () => {
      const oppList = await request(app)
        .get('/api/opportunities?search=Modernisation')
        .set('Cookie', adminCookie);
      const engOppId = oppList.body.items[0].id;

      const closedList = await request(app)
        .get('/api/opportunities?status=closed')
        .set('Cookie', adminCookie);
      const closedOppId = closedList.body.items[0].id;

      // Cross-employee IDOR blocked -> 403
      const empIdorGoal = await request(app)
        .post(`/api/opportunities/${engOppId}/growth-goals`)
        .set('Cookie', aidEmployeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: engDevEmpId,
          skillId: pgSkillId,
        });
      expect(empIdorGoal.status).toBe(403);

      // Manager cross-department conversion blocked -> 403
      const mgrCrossGoal = await request(app)
        .post(`/api/opportunities/${engOppId}/growth-goals`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: aidEmpId,
          skillId: pgSkillId,
        });
      expect(mgrCrossGoal.status).toBe(403);

      // Archived employee blocked -> 409
      const archivedGoal = await request(app)
        .post(`/api/opportunities/${engOppId}/growth-goals`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: archivedEmpId,
          skillId: pgSkillId,
        });
      expect(archivedGoal.status).toBe(409);

      // Closed opportunity blocked -> 409
      const closedGoal = await request(app)
        .post(`/api/opportunities/${closedOppId}/growth-goals`)
        .set('Cookie', adminCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: engDevEmpId,
          skillId: pgSkillId,
        });
      expect(closedGoal.status).toBe(409);

      // Skill not on opportunity -> 404
      const unrelatedSkillGoal = await request(app)
        .post(`/api/opportunities/${engOppId}/growth-goals`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          skillId: nlpSkillId,
        });
      expect(unrelatedSkillGoal.status).toBe(404);

      // Skill already met (TypeScript 4/4) -> 409
      const alreadyMetGoal = await request(app)
        .post(`/api/opportunities/${engOppId}/growth-goals`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          skillId: tsSkillId,
        });
      expect(alreadyMetGoal.status).toBe(409);

      // Transaction rollback test: employee attempts to convert gap with pre-completed milestone -> 403 and zero DB/audit writes
      const goalsBefore = await testDb.select().from(schema.developmentGoals);
      const auditsBefore = await testDb.select().from(schema.auditLogs);

      const rollbackAttempt = await request(app)
        .post(`/api/opportunities/${engOppId}/growth-goals`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          skillId: pgSkillId,
          milestones: [{ title: 'Sneaky completed step', isCompleted: true }],
        });
      expect(rollbackAttempt.status).toBe(403);

      const goalsAfterRollback = await testDb.select().from(schema.developmentGoals);
      const auditsAfterRollback = await testDb.select().from(schema.auditLogs);
      expect(goalsAfterRollback.length).toBe(goalsBefore.length);
      expect(auditsAfterRollback.length).toBe(auditsBefore.length);

      // Valid conversion by employee for own PostgreSQL gap (2/4) with incomplete milestone
      const convertRes = await request(app)
        .post(`/api/opportunities/${engOppId}/growth-goals`)
        .set('Cookie', employeeCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          skillId: pgSkillId,
          dueDate: '2027-03-15',
          milestones: [
            { title: 'Complete PostgreSQL Query Tuning Course', isCompleted: false },
          ],
        });
      expect(convertRes.status).toBe(201);
      expect(convertRes.body.goal.employeeId).toBe(engDevEmpId);
      expect(convertRes.body.goal.targetSkillId).toBe(pgSkillId);
      expect(convertRes.body.goal.sourceOpportunityId).toBe(engOppId);
      expect(convertRes.body.goal.status).toBe('not_started');
      expect(convertRes.body.goal.milestones).toHaveLength(1);
      expect(convertRes.body.goal.recommendationReason).toContain(
        'Backend API Modernisation'
      );

      // Duplicate active goal for same employee + skill blocked -> 409
      const dupGoalRes = await request(app)
        .post(`/api/opportunities/${engOppId}/growth-goals`)
        .set('Cookie', managerCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          employeeId: engDevEmpId,
          skillId: pgSkillId,
        });
      expect(dupGoalRes.status).toBe(409);

      // Verify matcher now flags hasActiveGoal = true for PostgreSQL gap
      const updatedMatches = await request(app)
        .get('/api/opportunities/matches')
        .set('Cookie', employeeCookie);
      const modernMatch = updatedMatches.body.items.find(
        (m: { opportunity: { id: number } }) => m.opportunity.id === engOppId
      );
      const pgGap = modernMatch.employeeSkillGaps.find(
        (g: { skillId: number }) => g.skillId === pgSkillId
      );
      expect(pgGap.hasActiveGoal).toBe(true);

      // Verify audit logs contain opportunity & goal events
      const logs = await testDb.select().from(schema.auditLogs);
      expect(logs.some((l) => l.entityType === 'opportunity')).toBe(true);
      expect(
        logs.some(
          (l) =>
            l.entityType === 'goal' &&
            l.entityId === convertRes.body.goal.id &&
            l.action === 'create'
        )
      ).toBe(true);
    });
  }
);
