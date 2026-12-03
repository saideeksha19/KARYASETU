import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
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

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

describe.skipIf(!hasDbEnv)(
  'KARYASETU Step 10: Overview Dashboard Backend APIs',
  () => {
    const testSchema = `karyasetu_test_overview_${Date.now()}_${process.pid}`;
    let adminSetupPool: Pool;
    let testPool: Pool;
    let testDb: NodePgDatabase<typeof schema>;
    let app: ReturnType<typeof createApiApp>;

    let engDeptId: number;
    let aidDeptId: number;
    let emptyDeptId: number;

    let adminEmpId: number;
    let engMgrEmpId: number;
    let engDevEmpId: number;
    let engLeaveEmpId: number;
    let aidEmpId: number;
    let archivedEmpId: number;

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

      // 1. Departments (including 1 completely empty department for 0-capacity testing)
      const [engDept, aidDept, emptyDept] = await testDb
        .insert(schema.departments)
        .values([
          { name: 'Engineering', code: 'ENG', description: 'Platform engineering' },
          { name: 'AI & Data', code: 'AID', description: 'Applied AI' },
          { name: 'Zero Headcount Lab', code: 'ZHL', description: 'Empty department' },
        ])
        .returning();
      engDeptId = engDept.id;
      aidDeptId = aidDept.id;
      emptyDeptId = emptyDept.id;

      // 2. Employees (ENG: 3 active + 1 on_leave + 1 archived; AID: 1 active)
      const [adminEmp, mgrEmp, devEmp, leaveEmp, aidEmp, archivedEmp] =
        await testDb
          .insert(schema.employees)
          .values([
            {
              employeeCode: 'KS-10001',
              fullName: 'Aarav Admin',
              email: 'aarav.admin@example.com',
              departmentId: engDeptId,
              designation: 'VP Engineering',
              joiningDate: '2023-01-15',
              employmentStatus: 'active',
              weeklyCapacityHours: 40,
            },
            {
              employeeCode: 'KS-10002',
              fullName: 'Maya Manager',
              email: 'maya.manager@example.com',
              departmentId: engDeptId,
              designation: 'Engineering Manager',
              joiningDate: '2024-02-10',
              employmentStatus: 'active',
              weeklyCapacityHours: 40,
            },
            {
              employeeCode: 'KS-10003',
              fullName: 'Kabir Developer',
              email: 'kabir.dev@example.com',
              departmentId: engDeptId,
              designation: 'Backend Engineer',
              joiningDate: isoDaysAgo(5), // recent addition
              employmentStatus: 'active',
              weeklyCapacityHours: 40,
            },
            {
              employeeCode: 'KS-10004',
              fullName: 'Nisha Leave',
              email: 'nisha.leave@example.com',
              departmentId: engDeptId,
              designation: 'QA Engineer',
              joiningDate: '2024-06-01',
              employmentStatus: 'on_leave',
              weeklyCapacityHours: 40,
            },
            {
              employeeCode: 'KS-10005',
              fullName: 'Zoya Analyst',
              email: 'zoya.analyst@example.com',
              departmentId: aidDeptId,
              designation: 'ML Engineer',
              joiningDate: isoDaysAgo(10), // recent addition
              employmentStatus: 'active',
              weeklyCapacityHours: 40,
            },
            {
              employeeCode: 'KS-10006',
              fullName: 'Archived Former',
              email: 'archived.former@example.com',
              departmentId: engDeptId,
              designation: 'Former Staff',
              joiningDate: isoDaysAgo(2), // recent date, but ARCHIVED so must be excluded!
              employmentStatus: 'archived',
              archivedAt: new Date(),
              weeklyCapacityHours: 40,
            },
          ])
          .returning();

      adminEmpId = adminEmp.id;
      engMgrEmpId = mgrEmp.id;
      engDevEmpId = devEmp.id;
      engLeaveEmpId = leaveEmp.id;
      aidEmpId = aidEmp.id;
      archivedEmpId = archivedEmp.id;

      // 3. Skills catalog, targets, and assignments
      const [tsSkill, pgSkill, pySkill] = await testDb
        .insert(schema.skillsCatalog)
        .values([
          { name: 'TypeScript', category: 'Engineering', description: 'Strict TS' },
          { name: 'PostgreSQL', category: 'Engineering', description: 'SQL & tuning' },
          { name: 'Python', category: 'Data', description: 'ML & scripting' },
        ])
        .returning();

      await testDb.insert(schema.departmentSkillTargets).values([
        {
          departmentId: engDeptId,
          skillId: tsSkill.id,
          targetProficiency: 4,
          targetCoveragePct: 75,
        },
        {
          departmentId: engDeptId,
          skillId: pgSkill.id,
          targetProficiency: 4,
          targetCoveragePct: 75,
        },
        {
          departmentId: aidDeptId,
          skillId: pySkill.id,
          targetProficiency: 4,
          targetCoveragePct: 100,
        },
      ]);

      await testDb.insert(schema.employeeSkills).values([
        { employeeId: engDevEmpId, skillId: tsSkill.id, proficiencyLevel: 4, yearsExperience: '3.0' },
        { employeeId: engDevEmpId, skillId: pgSkill.id, proficiencyLevel: 2, yearsExperience: '1.0' },
        { employeeId: engMgrEmpId, skillId: tsSkill.id, proficiencyLevel: 5, yearsExperience: '5.0' },
        { employeeId: aidEmpId, skillId: pySkill.id, proficiencyLevel: 5, yearsExperience: '4.0' },
        // Archived employee has max skills - must be excluded from skills analytics
        { employeeId: archivedEmpId, skillId: pgSkill.id, proficiencyLevel: 5, yearsExperience: '6.0' },
      ]);

      // 4. Growth goals & milestones
      const [kabirGoal, zoyaGoal, archivedGoal] = await testDb
        .insert(schema.developmentGoals)
        .values([
          {
            employeeId: engDevEmpId,
            targetSkillId: pgSkill.id,
            title: 'Master PostgreSQL Indexing',
            description: 'Raise Postgres proficiency to 4.',
            status: 'in_progress',
            progressPct: 50,
            dueDate: isoDaysAgo(3), // overdue active goal
          },
          {
            employeeId: aidEmpId,
            targetSkillId: pySkill.id,
            title: 'Productionize Eval Suite',
            description: 'Complete eval suite.',
            status: 'completed',
            progressPct: 100,
          },
          {
            employeeId: archivedEmpId,
            title: 'Archived Employee Goal',
            description: 'Must be excluded from growth analytics.',
            status: 'in_progress',
            progressPct: 25,
          },
        ])
        .returning();

      await testDb.insert(schema.learningMilestones).values([
        { goalId: kabirGoal.id, title: 'Read Query Planner Docs', isCompleted: true, sortOrder: 1 },
        { goalId: kabirGoal.id, title: 'Optimize Slow Join', isCompleted: false, sortOrder: 2 },
        { goalId: zoyaGoal.id, title: 'Ship Benchmark', isCompleted: true, sortOrder: 1 },
        { goalId: archivedGoal.id, title: 'Archived Milestone', isCompleted: false, sortOrder: 1 },
      ]);

      // 5. Workload tasks, check-ins (< 3 contributors initially), and follow-ups
      await testDb.insert(schema.workloadTasks).values([
        // Kabir: 45h active -> 112.5% overallocated, 1 overdue
        {
          employeeId: engDevEmpId,
          title: 'Core API Refactor',
          projectArea: 'Platform',
          estimatedHours: '45.0',
          priority: 'high',
          status: 'in_progress',
          dueDate: isoDaysAgo(2),
        },
        // Zoya: 24h active -> 60% balanced
        {
          employeeId: aidEmpId,
          title: 'Model Serving Tuning',
          projectArea: 'Inference',
          estimatedHours: '24.0',
          priority: 'medium',
          status: 'assigned',
        },
        // Completed task -> excluded from activeAssignedHours
        {
          employeeId: engMgrEmpId,
          title: 'Q3 Roadmap',
          projectArea: 'Planning',
          estimatedHours: '10.0',
          priority: 'low',
          status: 'completed',
        },
        // Archived employee task -> must be excluded from all workload analytics
        {
          employeeId: archivedEmpId,
          title: 'Archived Legacy Task',
          projectArea: 'Legacy',
          estimatedHours: '80.0',
          priority: 'critical',
          status: 'in_progress',
          dueDate: isoDaysAgo(10),
        },
      ]);

      // Only 2 distinct non-archived check-in contributors initially (below threshold of 3)
      // Plus 1 archived employee check-in (must NOT count toward threshold!)
      await testDb.insert(schema.workloadCheckins).values([
        {
          employeeId: engDevEmpId,
          weekStartDate: '2026-11-23',
          regularHours: '40.0',
          overtimeHours: '6.0',
          energyLevel: 2,
          note: 'PRIVATE_CHECKIN_NOTE_KABIR',
          privacyLevel: 'aggregate_only',
        },
        {
          employeeId: aidEmpId,
          weekStartDate: '2026-11-23',
          regularHours: '38.0',
          overtimeHours: '2.0',
          energyLevel: 4,
          note: 'PRIVATE_CHECKIN_NOTE_ZOYA',
          privacyLevel: 'aggregate_only',
        },
        {
          employeeId: archivedEmpId,
          weekStartDate: '2026-11-23',
          regularHours: '40.0',
          overtimeHours: '20.0',
          energyLevel: 1,
          note: 'ARCHIVED_CHECKIN_NOTE',
          privacyLevel: 'aggregate_only',
        },
      ]);

      await testDb.insert(schema.workloadFollowups).values({
        employeeId: engDevEmpId,
        actionType: 'task_rebalance',
        notes: 'CONFIDENTIAL_MANAGER_FOLLOWUP_NOTE_DO_NOT_LEAK',
        status: 'planned',
      });

      // 6. Internal opportunities
      const [engOpp, aidOpp, closedOpp] = await testDb
        .insert(schema.internalOpportunities)
        .values([
          {
            title: 'Staff Data Platform Project',
            opportunityType: 'project',
            departmentId: engDeptId,
            description: 'Lead Postgres partitioning initiative.',
            weeklyHoursRequired: 10,
            status: 'open',
          },
          {
            title: 'Applied ML Mentorship',
            opportunityType: 'mentorship',
            departmentId: aidDeptId,
            description: 'Mentor junior engineers on ML systems.',
            weeklyHoursRequired: 6,
            status: 'open',
          },
          {
            title: 'Closed Infrastructure Role',
            opportunityType: 'role',
            departmentId: engDeptId,
            description: 'Already filled role.',
            weeklyHoursRequired: 20,
            status: 'closed',
          },
        ])
        .returning();

      await testDb.insert(schema.opportunitySkills).values([
        { opportunityId: engOpp.id, skillId: tsSkill.id, minProficiency: 4, requirementType: 'required' },
        { opportunityId: engOpp.id, skillId: pgSkill.id, minProficiency: 4, requirementType: 'required' },
        { opportunityId: aidOpp.id, skillId: pySkill.id, minProficiency: 4, requirementType: 'required' },
        { opportunityId: closedOpp.id, skillId: tsSkill.id, minProficiency: 3, requirementType: 'required' },
      ]);

      // 7. Recognitions (approved vs flagged vs hidden vs archived recipient)
      await testDb.insert(schema.recognitions).values([
        {
          recipientEmployeeId: engDevEmpId,
          category: 'technical_craft',
          title: 'Resilient Auth Migration',
          message: 'Delivered zero-downtime auth cutover.',
          moderationStatus: 'approved',
        },
        {
          recipientEmployeeId: aidEmpId,
          category: 'innovation',
          title: 'Vector Search Speedup',
          message: 'Cut retrieval p95 latency in half.',
          moderationStatus: 'approved',
        },
        {
          recipientEmployeeId: engDevEmpId,
          category: 'collaboration',
          title: 'Flagged Recognition Must Be Excluded',
          message: 'Pending moderation review.',
          moderationStatus: 'flagged',
          moderationReason: 'Needs internal review',
        },
        {
          recipientEmployeeId: engDevEmpId,
          category: 'mentorship',
          title: 'Hidden Recognition Must Be Excluded',
          message: 'Hidden by admin.',
          moderationStatus: 'hidden',
          moderationReason: 'Policy violation',
        },
        {
          recipientEmployeeId: archivedEmpId,
          category: 'delivery_impact',
          title: 'Archived Recipient Recognition',
          message: 'Approved historically for archived employee.',
          moderationStatus: 'approved',
        },
      ]);

      // 8. Audit logs (including sensitive keys that must NEVER appear on overview)
      await testDb.insert(schema.auditLogs).values([
        {
          actorUserId: null,
          actorEmail: 'admin.seed@example.com',
          actorRole: 'admin',
          entityType: 'employee',
          entityId: engDevEmpId,
          entityLabel: 'KS-10003 · Kabir Developer',
          action: 'create',
          changesJson: {
            password: 'SUPER_SECRET_PASSWORD',
            note: 'PRIVATE_NOTE_IN_AUDIT',
          },
        },
        {
          actorUserId: null,
          actorEmail: 'admin.seed@example.com',
          actorRole: 'admin',
          entityType: 'recognition',
          entityId: 1,
          entityLabel: 'KS-10003 · Resilient Auth Migration',
          action: 'create',
          changesJson: { title: 'Resilient Auth Migration' },
        },
      ]);

      // 9. Bootstrap admin & log in manager and employee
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

    it('returns accurate organisation-wide overview for admin, enforces privacy threshold & archived exclusions, and handles empty/zero-capacity scopes safely', async () => {
      // Unauthenticated -> 401
      expect((await request(app).get('/api/analytics/overview')).status).toBe(401);

      // Strict query parameter validation -> 400
      expect(
        (
          await request(app)
            .get('/api/analytics/overview?fromDate=2026-02-30')
            .set('Cookie', adminCookie)
        ).status
      ).toBe(400);
      expect(
        (
          await request(app)
            .get('/api/analytics/overview?fromDate=2026-12-20&toDate=2026-12-01')
            .set('Cookie', adminCookie)
        ).status
      ).toBe(400);
      expect(
        (
          await request(app)
            .get('/api/analytics/overview?departmentId=999999')
            .set('Cookie', adminCookie)
        ).status
      ).toBe(404);
      expect(
        (
          await request(app)
            .get('/api/analytics/overview?departmentId=0')
            .set('Cookie', adminCookie)
        ).status
      ).toBe(400);
      expect(
        (
          await request(app)
            .get('/api/analytics/overview?departmentId=abc')
            .set('Cookie', adminCookie)
        ).status
      ).toBe(400);

      const res = await request(app)
        .get('/api/analytics/overview')
        .set('Cookie', adminCookie);
      expect(res.status).toBe(200);

      const body = res.body;
      expect(body.meta.scope).toBe('organization');
      expect(body.meta.timezone).toBe('UTC');
      expect(body.meta.archivedEmployeesExcluded).toBe(true);

      // Workforce: 4 active + 1 on_leave = 5 non-archived; 1 archived excluded
      expect(body.workforce.totalActiveEmployees).toBe(4);
      expect(body.workforce.totalOnLeaveEmployees).toBe(1);
      expect(body.workforce.totalWorkforceCount).toBe(5);
      expect(body.workforce.archivedExcludedCount).toBe(1);
      // Recent additions: Kabir + Zoya (archived employee excluded!)
      expect(body.workforce.recentAdditions.totalCount).toBe(2);
      expect(
        body.workforce.recentAdditions.items.some(
          (e: { id: number }) => e.id === archivedEmpId
        )
      ).toBe(false);

      // Skills intelligence
      expect(body.skillsIntelligence.totalCatalogSkills).toBe(3);
      expect(body.skillsIntelligence.totalSkillAssignments).toBe(4); // archived skill excluded
      expect(body.skillsIntelligence.highestPrioritySkillGaps.length).toBeGreaterThan(0);

      // Growth plans: Kabir (50%, in_progress, overdue) + Zoya (100%, completed) -> avg 75%, archived excluded
      expect(body.growthPlans.totalGoals).toBe(2);
      expect(body.growthPlans.activeGoals).toBe(1);
      expect(body.growthPlans.completedGoals).toBe(1);
      expect(body.growthPlans.goalCompletionRatePct).toBe(50);
      expect(body.growthPlans.averageGoalProgressPct).toBe(75);
      expect(body.growthPlans.overdueActiveGoalsCount).toBe(1);
      expect(body.growthPlans.milestones.totalMilestones).toBe(3);
      expect(body.growthPlans.milestones.completedMilestones).toBe(2);
      expect(body.growthPlans.milestones.completionRatePct).toBe(66.7);

      // Workload pulse: 5 non-archived * 40h = 200h capacity; 45 + 24 = 69h active -> 34.5%
      expect(body.workloadPulse.activeWorkforceCount).toBe(5);
      expect(body.workloadPulse.totalWeeklyCapacityHours).toBe(200);
      expect(body.workloadPulse.totalActiveAssignedHours).toBe(69);
      expect(body.workloadPulse.overallUtilizationPct).toBe(34.5);
      expect(body.workloadPulse.distributionSummary.overallocatedCount).toBe(1);
      expect(body.workloadPulse.distributionSummary.balancedCount).toBe(1);
      expect(body.workloadPulse.distributionSummary.underutilizedCount).toBe(3);
      expect(body.workloadPulse.taskSummary.overdueTaskCount).toBe(1); // archived overdue task excluded

      // Check-in privacy threshold: only 2 non-archived contributors -> suppressed!
      expect(body.workloadPulse.checkInAggregates.suppressed).toBe(true);
      expect(body.workloadPulse.checkInAggregates.contributorCount).toBe(2);
      expect(body.workloadPulse.checkInAggregates.averageEnergyLevel).toBeNull();
      expect(body.workloadPulse.checkInAggregates.averageOvertimeHours).toBeNull();

      // Opportunity intelligence
      expect(body.opportunityIntelligence.totalOpportunities).toBe(3);
      expect(body.opportunityIntelligence.openOpportunities).toBe(2);
      expect(body.opportunityIntelligence.openByType.project).toBe(1);
      expect(body.opportunityIntelligence.openByType.mentorship).toBe(1);
      expect(body.opportunityIntelligence.matchingInsights.topMatches.length).toBeGreaterThan(0);

      // Recognition: only 2 approved non-archived recognitions (flagged, hidden, archived excluded)
      expect(body.recognition.approvedCount).toBe(2);
      expect(body.recognition.recentApproved).toHaveLength(2);
      expect(body.recognition.monthlyTrends.length).toBe(1);
      expect(body.recognition.monthlyTrends[0].count).toBe(2);

      // Recent activity (admin): accessible, never exposes passwords or private check-in/follow-up notes
      expect(body.recentActivity.accessible).toBe(true);
      expect(body.recentActivity.items.length).toBeGreaterThanOrEqual(2);
      const serialized = JSON.stringify(body);
      expect(serialized).not.toContain('PRIVATE_CHECKIN_NOTE_KABIR');
      expect(serialized).not.toContain('PRIVATE_CHECKIN_NOTE_ZOYA');
      expect(serialized).not.toContain('CONFIDENTIAL_MANAGER_FOLLOWUP_NOTE_DO_NOT_LEAK');
      expect(serialized).not.toContain('SUPER_SECRET_PASSWORD');
      expect(serialized).not.toContain('PRIVATE_NOTE_IN_AUDIT');

      // Empty/zero-capacity department filter -> zero division-by-zero errors
      const emptyDeptRes = await request(app)
        .get(`/api/analytics/overview?departmentId=${emptyDeptId}`)
        .set('Cookie', adminCookie);
      expect(emptyDeptRes.status).toBe(200);
      expect(emptyDeptRes.body.meta.scope).toBe('department');
      expect(emptyDeptRes.body.workforce.totalWorkforceCount).toBe(0);
      expect(emptyDeptRes.body.skillsIntelligence.overallAverageCoveragePct).toBe(0);
      expect(emptyDeptRes.body.growthPlans.goalCompletionRatePct).toBe(0);
      expect(emptyDeptRes.body.growthPlans.milestones.completionRatePct).toBe(0);
      expect(emptyDeptRes.body.workloadPulse.overallUtilizationPct).toBe(0);
      expect(emptyDeptRes.body.opportunityIntelligence.openOpportunities).toBe(0);
      expect(emptyDeptRes.body.recognition.approvedCount).toBe(0);

      // Add a 3rd distinct non-archived check-in contributor -> org aggregates become unsuppressed
      await testDb.insert(schema.workloadCheckins).values({
        employeeId: engLeaveEmpId,
        weekStartDate: '2026-11-23',
        regularHours: '30.0',
        overtimeHours: '0.0',
        energyLevel: 3,
        note: 'PRIVATE_CHECKIN_NOTE_NISHA',
        privacyLevel: 'aggregate_only',
      });

      const afterThirdCheckin = await request(app)
        .get('/api/analytics/overview?weekStartDate=2026-11-23')
        .set('Cookie', adminCookie);
      expect(afterThirdCheckin.status).toBe(200);
      expect(afterThirdCheckin.body.workloadPulse.checkInAggregates.suppressed).toBe(false);
      expect(afterThirdCheckin.body.workloadPulse.checkInAggregates.contributorCount).toBe(3);
      expect(afterThirdCheckin.body.workloadPulse.checkInAggregates.averageEnergyLevel).toBe(3);
      expect(JSON.stringify(afterThirdCheckin.body)).not.toContain('PRIVATE_CHECKIN_NOTE_NISHA');

      // Weekly trend buckets are individually privacy-suppressed when under threshold
      const weeklyTrends =
        afterThirdCheckin.body.workloadPulse.checkInAggregates.weeklyTrends;
      expect(weeklyTrends).toHaveLength(1);
      expect(weeklyTrends[0].weekStartDate).toBe('2026-11-23');
      expect(weeklyTrends[0].suppressed).toBe(false);
      expect(weeklyTrends[0].contributorCount).toBe(3);
      expect(weeklyTrends[0].averageEnergyLevel).toBe(3);
      expect(weeklyTrends[0].averageOvertimeHours).toBe(2.7);

      // Date boundary filtering on recognition/recentAdditions
      const pastWindow = await request(app)
        .get('/api/analytics/overview?fromDate=2020-01-01&toDate=2020-12-31')
        .set('Cookie', adminCookie);
      expect(pastWindow.status).toBe(200);
      expect(pastWindow.body.workforce.recentAdditions.totalCount).toBe(0);
      expect(pastWindow.body.recognition.approvedCount).toBe(0);
      expect(pastWindow.body.recentActivity.items).toHaveLength(0);
    });

    it('restricts manager dashboard to assigned department and hides private audit logs & cross-department data', async () => {
      // Cross-department IDOR -> 403
      const crossDept = await request(app)
        .get(`/api/analytics/overview?departmentId=${aidDeptId}`)
        .set('Cookie', managerCookie);
      expect(crossDept.status).toBe(403);

      const res = await request(app)
        .get('/api/analytics/overview')
        .set('Cookie', managerCookie);
      expect(res.status).toBe(200);

      const body = res.body;
      expect(body.meta.scope).toBe('department');
      expect(body.meta.scopedDepartmentId).toBe(engDeptId);

      // Only ENG workforce: 3 active + 1 on_leave = 4 (Zoya in AID & archived excluded)
      expect(body.workforce.totalActiveEmployees).toBe(3);
      expect(body.workforce.totalOnLeaveEmployees).toBe(1);
      expect(body.workforce.totalWorkforceCount).toBe(4);
      expect(body.workforce.byDepartment).toHaveLength(1);
      expect(body.workforce.byDepartment[0].departmentId).toBe(engDeptId);
      expect(body.workforce.recentAdditions.totalCount).toBe(1); // Only Kabir

      // Growth plans: only Kabir's goal in ENG
      expect(body.growthPlans.totalGoals).toBe(1);
      expect(body.growthPlans.activeGoals).toBe(1);
      expect(body.growthPlans.completedGoals).toBe(0);
      expect(body.growthPlans.milestones.totalMilestones).toBe(2);
      expect(body.growthPlans.milestones.completedMilestones).toBe(1);

      // Workload: ENG capacity = 4 * 40 = 160h, active = 45h (Kabir)
      expect(body.workloadPulse.totalWeeklyCapacityHours).toBe(160);
      expect(body.workloadPulse.totalActiveAssignedHours).toBe(45);
      // ENG only has 2 check-in contributors (Kabir + Nisha; Zoya is AID) -> suppressed!
      expect(body.workloadPulse.checkInAggregates.suppressed).toBe(true);
      expect(body.workloadPulse.checkInAggregates.contributorCount).toBe(2);

      // Opportunities: scoped to ENG (1 open project, 1 closed role)
      expect(body.opportunityIntelligence.totalOpportunities).toBe(2);
      expect(body.opportunityIntelligence.openOpportunities).toBe(1);

      // Recognition: only Kabir's 1 approved ENG recognition
      expect(body.recognition.approvedCount).toBe(1);
      expect(body.recognition.recentApproved[0].recipientEmployeeId).toBe(engDevEmpId);

      // Audit logs restricted for managers
      expect(body.recentActivity.accessible).toBe(false);
      expect(body.recentActivity.items).toEqual([]);

      const serialized = JSON.stringify(body);
      expect(serialized).not.toContain('PRIVATE_CHECKIN_NOTE_KABIR');
      expect(serialized).not.toContain('PRIVATE_CHECKIN_NOTE_NISHA');
      expect(serialized).not.toContain('Flagged Recognition Must Be Excluded');
      expect(serialized).not.toContain('Hidden Recognition Must Be Excluded');
    });

    it('returns personal-only overview for employees with zero org statistics, manager notes, or audit history', async () => {
      // Employee cannot query department analytics -> 403
      expect(
        (
          await request(app)
            .get(`/api/analytics/overview?departmentId=${engDeptId}`)
            .set('Cookie', employeeCookie)
        ).status
      ).toBe(403);

      const res = await request(app)
        .get('/api/analytics/overview')
        .set('Cookie', employeeCookie);
      expect(res.status).toBe(200);

      const body = res.body;
      expect(body.meta.scope).toBe('self');
      expect(body.profile.id).toBe(engDevEmpId);
      expect(body.workforce).toBeNull();

      // Own skills & gaps
      expect(body.skillsIntelligence.assignedSkillCount).toBe(2);
      expect(body.skillsIntelligence.targetsMetCount).toBe(1);
      expect(body.skillsIntelligence.skillGapCount).toBe(1);
      expect(body.skillsIntelligence).not.toHaveProperty('departmentCoverage');

      // Own growth plans
      expect(body.growthPlans.totalGoals).toBe(1);
      expect(body.growthPlans.activeGoals).toBe(1);
      expect(body.growthPlans.overdueActiveGoalsCount).toBe(1);
      expect(body.growthPlans.milestones.totalMilestones).toBe(2);
      expect(body.growthPlans.milestones.completedMilestones).toBe(1);

      // Own workload summary (no peer distribution, no manager follow-up notes)
      expect(body.workloadPulse.weeklyCapacityHours).toBe(40);
      expect(body.workloadPulse.activeAssignedHours).toBe(45);
      expect(body.workloadPulse.utilizationPct).toBe(112.5);
      expect(body.workloadPulse.loadBand).toBe('overallocated');
      expect(body.workloadPulse.followupSummary.totalCount).toBe(1);
      expect(body.workloadPulse).not.toHaveProperty('distributionSummary');
      expect(body.workloadPulse).not.toHaveProperty('departmentWorkloads');

      // Open opportunities & personal matches only
      expect(body.opportunityIntelligence.openOpportunities).toBe(2);
      expect(body.opportunityIntelligence).not.toHaveProperty('byStatus');
      expect(body.opportunityIntelligence.recommendedMatches.length).toBeGreaterThan(0);

      // Own approved recognitions only
      expect(body.recognition.approvedCount).toBe(1);
      expect(body.recognition.byCategory.technical_craft).toBe(1);
      expect(body.recognition.recentApproved).toHaveLength(1);
      expect(body.recognition.recentApproved[0].title).toBe('Resilient Auth Migration');

      // Restricted audit history
      expect(body.recentActivity.accessible).toBe(false);
      expect(body.recentActivity.items).toEqual([]);

      const serialized = JSON.stringify(body);
      expect(serialized).not.toContain('CONFIDENTIAL_MANAGER_FOLLOWUP_NOTE_DO_NOT_LEAK');
      expect(serialized).not.toContain('PRIVATE_CHECKIN_NOTE_ZOYA');
      expect(serialized).not.toContain('PRIVATE_CHECKIN_NOTE_NISHA');
      expect(serialized).not.toContain('Flagged Recognition Must Be Excluded');
      expect(serialized).not.toContain('Hidden Recognition Must Be Excluded');
      expect(serialized).not.toContain('SUPER_SECRET_PASSWORD');
    });

    it('supports admin department-scoped overview with department-only skills, growth, workload, opportunity and recognition data', async () => {
      const res = await request(app)
        .get(`/api/analytics/overview?departmentId=${engDeptId}`)
        .set('Cookie', adminCookie);
      expect(res.status).toBe(200);

      const body = res.body;
      expect(body.meta.scope).toBe('department');
      expect(body.meta.scopedDepartmentId).toBe(engDeptId);

      // ENG: 3 active + 1 on_leave = 4 non-archived, 1 archived excluded
      expect(body.workforce.totalActiveEmployees).toBe(3);
      expect(body.workforce.totalOnLeaveEmployees).toBe(1);
      expect(body.workforce.totalWorkforceCount).toBe(4);
      expect(body.workforce.archivedExcludedCount).toBe(1);
      expect(body.workforce.byDepartment).toHaveLength(1);
      expect(body.workforce.byDepartment[0].departmentId).toBe(engDeptId);
      expect(body.workforce.recentAdditions.totalCount).toBe(1);

      // ENG targets: TS 2/4 covered & meeting target, PG 1/4 and 0 meeting target
      expect(body.skillsIntelligence.totalCatalogSkills).toBe(3);
      expect(body.skillsIntelligence.totalSkillAssignments).toBe(3);
      expect(body.skillsIntelligence.skillsRequiringDevelopmentCount).toBe(2);
      expect(body.skillsIntelligence.overallAverageCoveragePct).toBe(37.5);
      expect(body.skillsIntelligence.overallTargetMetCoveragePct).toBe(25);
      expect(body.skillsIntelligence.departmentCoverage).toHaveLength(1);
      expect(body.skillsIntelligence.departmentCoverage[0].targetsCount).toBe(2);
      expect(body.skillsIntelligence.departmentCoverage[0].targetsMetCount).toBe(0);
      expect(body.skillsIntelligence.topSkills[0].skillName).toBe('TypeScript');
      expect(body.skillsIntelligence.highestPrioritySkillGaps).toHaveLength(2);
      expect(body.skillsIntelligence.highestPrioritySkillGaps[0].skillName).toBe(
        'PostgreSQL'
      );

      // ENG growth: only Kabir's active, overdue goal
      expect(body.growthPlans.totalGoals).toBe(1);
      expect(body.growthPlans.activeGoals).toBe(1);
      expect(body.growthPlans.completedGoals).toBe(0);
      expect(body.growthPlans.averageGoalProgressPct).toBe(50);
      expect(body.growthPlans.overdueActiveGoalsCount).toBe(1);
      expect(body.growthPlans.milestones.totalMilestones).toBe(2);
      expect(body.growthPlans.milestones.completedMilestones).toBe(1);

      // ENG workload: 4 * 40h capacity, 45h active (Kabir), 2 check-in contributors
      expect(body.workloadPulse.activeWorkforceCount).toBe(4);
      expect(body.workloadPulse.totalWeeklyCapacityHours).toBe(160);
      expect(body.workloadPulse.totalActiveAssignedHours).toBe(45);
      expect(body.workloadPulse.overallUtilizationPct).toBe(28.1);
      expect(body.workloadPulse.distributionSummary.overallocatedCount).toBe(1);
      expect(body.workloadPulse.distributionSummary.balancedCount).toBe(0);
      expect(body.workloadPulse.distributionSummary.underutilizedCount).toBe(3);
      expect(body.workloadPulse.taskSummary.overdueTaskCount).toBe(1);
      expect(body.workloadPulse.departmentWorkloads).toHaveLength(1);
      expect(body.workloadPulse.checkInAggregates.suppressed).toBe(true);
      expect(body.workloadPulse.checkInAggregates.contributorCount).toBe(2);

      // ENG opportunities: 1 open project + 1 closed role
      expect(body.opportunityIntelligence.totalOpportunities).toBe(2);
      expect(body.opportunityIntelligence.openOpportunities).toBe(1);
      expect(body.opportunityIntelligence.byStatus.open).toBe(1);
      expect(body.opportunityIntelligence.byStatus.closed).toBe(1);
      expect(body.opportunityIntelligence.openByType.project).toBe(1);
      expect(body.opportunityIntelligence.byDepartment).toHaveLength(1);
      expect(body.opportunityIntelligence.byDepartment[0].openCount).toBe(1);
      expect(body.opportunityIntelligence.byDepartment[0].totalCount).toBe(2);

      // ENG recognition: only the approved technical_craft entry
      expect(body.recognition.approvedCount).toBe(1);
      expect(body.recognition.byCategory.technical_craft).toBe(1);

      const serialized = JSON.stringify(body);
      expect(serialized).not.toContain('PRIVATE_CHECKIN_NOTE_KABIR');
      expect(serialized).not.toContain('PRIVATE_CHECKIN_NOTE_NISHA');
      expect(serialized).not.toContain('Flagged Recognition Must Be Excluded');
    });

    it('rejects manager and employee accounts without an assigned scope, while allowing a manager to pass their own department explicitly', async () => {
      const noDeptHash = await hashPassword('NoScopePass#2026!');
      await testDb.insert(schema.users).values([
        {
          email: 'nodep.manager@example.com',
          fullName: 'No Dept Manager',
          passwordHash: noDeptHash,
          role: 'manager',
          employeeId: null,
          isActive: true,
        },
        {
          email: 'noprofile.employee@example.com',
          fullName: 'No Profile Employee',
          passwordHash: noDeptHash,
          role: 'employee',
          employeeId: null,
          isActive: true,
        },
      ]);

      const noDeptLogin = await request(app).post('/api/auth/login').send({
        email: 'nodep.manager@example.com',
        password: 'NoScopePass#2026!',
      });
      expect(noDeptLogin.status).toBe(200);
      const noDeptCookie = noDeptLogin.headers['set-cookie'][0].split(';')[0];

      const noProfileLogin = await request(app).post('/api/auth/login').send({
        email: 'noprofile.employee@example.com',
        password: 'NoScopePass#2026!',
      });
      expect(noProfileLogin.status).toBe(200);
      const noProfileCookie = noProfileLogin.headers['set-cookie'][0].split(';')[0];

      expect(
        (
          await request(app)
            .get('/api/analytics/overview')
            .set('Cookie', noDeptCookie)
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .get('/api/analytics/overview')
            .set('Cookie', noProfileCookie)
        ).status
      ).toBe(403);

      const ownDept = await request(app)
        .get(`/api/analytics/overview?departmentId=${engDeptId}`)
        .set('Cookie', managerCookie);
      expect(ownDept.status).toBe(200);
      expect(ownDept.body.meta.scope).toBe('department');
      expect(ownDept.body.meta.scopedDepartmentId).toBe(engDeptId);
    });

    it('applies date-range check-in aggregates and anchors the default recent-additions window to toDate', async () => {
      // Explicit fromDate/toDate (no weekStartDate) triggers date-bounded aggregates
      const bounded = await request(app)
        .get('/api/analytics/overview?fromDate=2026-11-23&toDate=2026-11-23')
        .set('Cookie', adminCookie);
      expect(bounded.status).toBe(200);
      const aggregates = bounded.body.workloadPulse.checkInAggregates;
      expect(aggregates.suppressed).toBe(false);
      expect(aggregates.contributorCount).toBe(3);
      expect(aggregates.checkinCount).toBe(3);
      expect(aggregates.averageEnergyLevel).toBe(3);
      expect(aggregates.averageRegularHours).toBe(36);
      expect(aggregates.averageOvertimeHours).toBe(2.7);

      // Historical toDate anchors the 30-day recent-additions window to that date
      const historical = await request(app)
        .get('/api/analytics/overview?toDate=2024-02-20')
        .set('Cookie', adminCookie);
      expect(historical.status).toBe(200);
      expect(historical.body.workforce.recentAdditions.windowStart).toBe(
        '2024-01-21'
      );
      expect(historical.body.workforce.recentAdditions.windowEnd).toBe(
        '2024-02-20'
      );
      expect(historical.body.workforce.recentAdditions.totalCount).toBe(1);
      expect(
        historical.body.workforce.recentAdditions.items[0].employeeCode
      ).toBe('KS-10002');
      // No check-ins fall inside that historical range, so aggregates stay suppressed
      expect(historical.body.workloadPulse.checkInAggregates.suppressed).toBe(
        true
      );
      expect(
        historical.body.workloadPulse.checkInAggregates.contributorCount
      ).toBe(0);
    });

    it('handles a completely empty database safely without division-by-zero or null crashes', async () => {
      const emptySchema = `karyasetu_test_empty_${Date.now()}_${process.pid}`;
      await adminSetupPool.query(`CREATE SCHEMA "${emptySchema}"`);

      const migrationFiles = ['0000_perpetual_vengeance.sql', '0001_audit_logs_append_only.sql', '0002_password_reset_tokens.sql', '0003_pending_approval.sql'];
      const rawSql = migrationFiles
        .map((f) => fs.readFileSync(path.resolve(process.cwd(), 'drizzle', f), 'utf8')).join('\n');
      const scopedSql = rawSql
        .replaceAll('"public".', `"${emptySchema}".`)
        .replaceAll('--> statement-breakpoint', '');

      const setupClient = await adminSetupPool.connect();
      try {
        await setupClient.query(`SET search_path TO "${emptySchema}"`);
        await setupClient.query(scopedSql);
      } finally {
        setupClient.release();
      }

      const emptyPool = new Pool({
        host: process.env.SQL_HOST,
        user: process.env.SQL_ADMIN_USER,
        password: process.env.SQL_ADMIN_PASSWORD,
        database: process.env.SQL_DB_NAME,
        max: 4,
        connectionTimeoutMillis: 15000,
        options: `-c search_path=${emptySchema}`,
      });

      try {
        const emptyDb = drizzle(emptyPool, { schema });
        const emptyApp = createApiApp({ database: emptyDb, pgPool: emptyPool });

        // Bootstrap an admin user without any employee records
        const bootRes = await request(emptyApp).post('/api/auth/bootstrap').send({
          fullName: 'Empty Org Admin',
          email: 'empty.admin@example.com',
          password: 'AdminPassword#2026!',
        });
        expect(bootRes.status).toBe(201);
        const cookie = bootRes.headers['set-cookie'][0].split(';')[0];

        const res = await request(emptyApp)
          .get('/api/analytics/overview')
          .set('Cookie', cookie);
        expect(res.status).toBe(200);
        expect(res.body.workforce.totalWorkforceCount).toBe(0);
        expect(res.body.skillsIntelligence.totalCatalogSkills).toBe(0);
        expect(res.body.skillsIntelligence.overallAverageCoveragePct).toBe(0);
        expect(res.body.growthPlans.totalGoals).toBe(0);
        expect(res.body.growthPlans.goalCompletionRatePct).toBe(0);
        expect(res.body.growthPlans.milestones.completionRatePct).toBe(0);
        expect(res.body.workloadPulse.overallUtilizationPct).toBe(0);
        expect(res.body.workloadPulse.checkInAggregates.suppressed).toBe(true);
        expect(res.body.opportunityIntelligence.openOpportunities).toBe(0);
        expect(res.body.recognition.approvedCount).toBe(0);
      } finally {
        await emptyPool.end();
        await adminSetupPool.query(`DROP SCHEMA IF EXISTS "${emptySchema}" CASCADE`);
      }
    });
  }
);
