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

/**
 * Contract tests for the dashboard integration.
 *
 * Every assertion below mirrors a field the frontend pages actually read in
 * `src/pages/*` via `src/lib/api.ts`, so a backend shape change that would
 * break the UI fails here rather than in the browser.
 */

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

describe.skipIf(!hasDbEnv)('KARYASETU Step 12: frontend ↔ backend contracts', () => {
  const testSchema = `karyasetu_test_frontend_${Date.now()}_${process.pid}`;
  let adminSetupPool: Pool;
  let testPool: Pool;
  let testDb: NodePgDatabase<typeof schema>;
  let app: ReturnType<typeof createApiApp>;

  let engDeptId: number;
  let aidDeptId: number;
  let adminEmpId: number;
  let mgrEmpId: number;
  let devEmpId: number;
  let aidEmpId: number;

  let tsSkillId: number;
  let pgSkillId: number;
  let goalId: number;
  let milestoneId: number;
  let taskId: number;
  let opportunityId: number;
  let recognitionId: number;

  let adminCookie: string;
  let managerCookie: string;
  let employeeCookie: string;

  // The browser client sends this header on mutations; the CSRF guard requires it.
  const csrf = { 'X-Requested-With': 'XMLHttpRequest' };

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
      .map((f) => fs.readFileSync(path.resolve(process.cwd(), 'drizzle', f), 'utf8'))
      .join('\n');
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
          employeeCode: 'KS-20001',
          fullName: 'Aarav Admin',
          email: 'aarav.admin@example.com',
          departmentId: engDeptId,
          designation: 'VP Engineering',
          joiningDate: '2023-01-15',
          employmentStatus: 'active',
          weeklyCapacityHours: 40,
        },
        {
          employeeCode: 'KS-20002',
          fullName: 'Maya Manager',
          email: 'maya.manager@example.com',
          departmentId: engDeptId,
          designation: 'Engineering Manager',
          joiningDate: '2023-03-01',
          employmentStatus: 'active',
          weeklyCapacityHours: 40,
        },
        {
          employeeCode: 'KS-20003',
          fullName: 'Kabir Developer',
          email: 'kabir.dev@example.com',
          departmentId: engDeptId,
          designation: 'Senior Engineer',
          joiningDate: isoDaysAgo(30),
          employmentStatus: 'active',
          weeklyCapacityHours: 40,
        },
        {
          employeeCode: 'KS-20004',
          fullName: 'Zoya Analyst',
          email: 'zoya.analyst@example.com',
          departmentId: aidDeptId,
          designation: 'ML Engineer',
          joiningDate: isoDaysAgo(20),
          employmentStatus: 'active',
          weeklyCapacityHours: 40,
        },
      ])
      .returning();

    adminEmpId = adminEmp.id;
    mgrEmpId = mgrEmp.id;
    devEmpId = devEmp.id;
    aidEmpId = aidEmp.id;

    const [tsSkill, pgSkill] = await testDb
      .insert(schema.skillsCatalog)
      .values([
        { name: 'TypeScript', category: 'Engineering', description: 'Strict TS' },
        { name: 'PostgreSQL', category: 'Engineering', description: 'SQL & tuning' },
      ])
      .returning();
    tsSkillId = tsSkill.id;
    pgSkillId = pgSkill.id;

    await testDb.insert(schema.departmentSkillTargets).values([
      { departmentId: engDeptId, skillId: tsSkillId, targetProficiency: 4, targetCoveragePct: 75 },
      { departmentId: engDeptId, skillId: pgSkillId, targetProficiency: 4, targetCoveragePct: 50 },
    ]);

    await testDb.insert(schema.employeeSkills).values([
      { employeeId: devEmpId, skillId: tsSkillId, proficiencyLevel: 4, yearsExperience: '3.0' },
      { employeeId: devEmpId, skillId: pgSkillId, proficiencyLevel: 2, yearsExperience: '1.0' },
      { employeeId: mgrEmpId, skillId: tsSkillId, proficiencyLevel: 5, yearsExperience: '5.0' },
    ]);

    const [goal] = await testDb
      .insert(schema.developmentGoals)
      .values({
        employeeId: devEmpId,
        targetSkillId: pgSkillId,
        title: 'Master PostgreSQL Indexing',
        description: 'Raise Postgres proficiency to 4.',
        status: 'in_progress',
        progressPct: 50,
        dueDate: isoDaysAgo(3),
      })
      .returning();
    goalId = goal.id;

    const [milestone] = await testDb
      .insert(schema.learningMilestones)
      .values([
        { goalId, title: 'Read Query Planner Docs', isCompleted: true, sortOrder: 1 },
        { goalId, title: 'Optimize Slow Join', isCompleted: false, sortOrder: 2 },
      ])
      .returning();
    milestoneId = milestone.id;

    const [task] = await testDb
      .insert(schema.workloadTasks)
      .values({
        employeeId: devEmpId,
        title: 'Core API Refactor',
        projectArea: 'Platform',
        estimatedHours: '32.0',
        priority: 'high',
        status: 'in_progress',
        dueDate: isoDaysAgo(2),
      })
      .returning();
    taskId = task.id;

    await testDb.insert(schema.workloadCheckins).values([
      {
        employeeId: devEmpId,
        weekStartDate: '2026-11-23',
        regularHours: '40.0',
        overtimeHours: '6.0',
        energyLevel: 2,
        note: 'PRIVATE_CHECKIN_NOTE',
        privacyLevel: 'aggregate_only',
      },
      {
        employeeId: mgrEmpId,
        weekStartDate: '2026-11-23',
        regularHours: '40.0',
        overtimeHours: '2.0',
        energyLevel: 4,
        note: 'PRIVATE_MANAGER_NOTE',
        privacyLevel: 'manager_visible',
      },
      {
        employeeId: aidEmpId,
        weekStartDate: '2026-11-23',
        regularHours: '38.0',
        overtimeHours: '0.0',
        energyLevel: 4,
        note: null,
        privacyLevel: 'aggregate_only',
      },
    ]);

    await testDb.insert(schema.workloadFollowups).values({
      employeeId: devEmpId,
      actionType: 'task_rebalance',
      notes: 'CONFIDENTIAL_FOLLOWUP_NOTE',
      status: 'planned',
    });

    const [opportunity] = await testDb
      .insert(schema.internalOpportunities)
      .values({
        title: 'Staff Data Platform Project',
        opportunityType: 'project',
        departmentId: engDeptId,
        description: 'Lead the Postgres partitioning initiative.',
        weeklyHoursRequired: 10,
        status: 'open',
      })
      .returning();
    opportunityId = opportunity.id;

    await testDb.insert(schema.opportunitySkills).values([
      { opportunityId, skillId: tsSkillId, minProficiency: 4, requirementType: 'required' },
      { opportunityId, skillId: pgSkillId, minProficiency: 4, requirementType: 'required' },
    ]);

    const [recognition] = await testDb
      .insert(schema.recognitions)
      .values({
        recipientEmployeeId: devEmpId,
        category: 'technical_craft',
        title: 'Resilient Auth Migration',
        message: 'Delivered a zero-downtime auth cutover.',
        moderationStatus: 'approved',
      })
      .returning();
    recognitionId = recognition.id;

    await testDb.insert(schema.auditLogs).values({
      actorUserId: null,
      actorEmail: 'admin.seed@example.com',
      actorRole: 'admin',
      entityType: 'employee',
      entityId: devEmpId,
      entityLabel: 'KS-20003 · Kabir Developer',
      action: 'update',
      changesJson: { password: 'SUPER_SECRET_PASSWORD', private_note: 'PRIVATE_NOTE' },
    });

    const bootRes = await request(app).post('/api/auth/bootstrap').send({
      fullName: 'Aarav Admin',
      email: 'aarav.admin@example.com',
      password: 'AdminPassword#2026!',
      employeeId: adminEmpId,
    });
    expect(bootRes.status).toBe(201);
    adminCookie = bootRes.headers['set-cookie'][0].split(';')[0];

    const [mgrHash, devHash] = await Promise.all([
      hashPassword('ManagerPass#2026!'),
      hashPassword('EmployeePass#2026!'),
    ]);
    await testDb.insert(schema.users).values([
      {
        email: 'maya.manager@example.com',
        fullName: 'Maya Manager',
        passwordHash: mgrHash,
        role: 'manager',
        employeeId: mgrEmpId,
        isActive: true,
      },
      {
        email: 'kabir.dev@example.com',
        fullName: 'Kabir Developer',
        passwordHash: devHash,
        role: 'employee',
        employeeId: devEmpId,
        isActive: true,
      },
    ]);

    const mgrLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'maya.manager@example.com', password: 'ManagerPass#2026!' });
    expect(mgrLogin.status).toBe(200);
    managerCookie = mgrLogin.headers['set-cookie'][0].split(';')[0];

    const devLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'kabir.dev@example.com', password: 'EmployeePass#2026!' });
    expect(devLogin.status).toBe(200);
    employeeCookie = devLogin.headers['set-cookie'][0].split(';')[0];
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

  it('session endpoint returns the fields the app shell needs', async () => {
    const res = await request(app).get('/api/auth/me').set('Cookie', employeeCookie);
    expect(res.status).toBe(200);
    expect(res.body.authenticated).toBe(true);
    expect(res.body.user.role).toBe('employee');
    expect(res.body.user.email).toBe('kabir.dev@example.com');
    expect(res.body.user.fullName).toBe('Kabir Developer');
    expect(res.body.user.employeeId).toBe(devEmpId);
  });

  it('overview analytics exposes every dashboard section', async () => {
    const res = await request(app).get('/api/analytics/overview').set('Cookie', adminCookie);
    expect(res.status).toBe(200);
    for (const key of [
      'meta',
      'workforce',
      'skillsIntelligence',
      'growthPlans',
      'workloadPulse',
      'opportunityIntelligence',
      'recognition',
      'recentActivity',
    ]) {
      expect(res.body).toHaveProperty(key);
    }
    expect(res.body.workforce.totalActiveEmployees).toBe(4);
    expect(res.body.growthPlans.totalGoals).toBe(1);
    expect(res.body.recognition.approvedCount).toBe(1);
    expect(res.body.recentActivity.accessible).toBe(true);
  });

  it('directory endpoints support search, profile and department lookups', async () => {
    const list = await request(app)
      .get('/api/employees?search=Kabir&pageSize=10&sortBy=fullName&sortOrder=asc')
      .set('Cookie', adminCookie);
    expect(list.status).toBe(200);
    expect(list.body.pagination).toMatchObject({ page: 1, pageSize: 10, totalItems: 1 });
    expect(list.body.items[0]).toMatchObject({
      employeeCode: 'KS-20003',
      departmentCode: 'ENG',
      employmentStatus: 'active',
    });

    const profile = await request(app)
      .get(`/api/employees/${devEmpId}/profile`)
      .set('Cookie', adminCookie);
    expect(profile.status).toBe(200);
    expect(profile.body.profile.overview.fullName).toBe('Kabir Developer');
    expect(Array.isArray(profile.body.profile.skillsAndGaps.skills)).toBe(true);
    expect(Array.isArray(profile.body.profile.growthAndMilestones.goals)).toBe(true);
    expect(profile.body.profile.workloadAndPulse.tasks.length).toBeGreaterThan(0);

    const departments = await request(app)
      .get('/api/departments')
      .set('Cookie', adminCookie);
    expect(departments.status).toBe(200);
    expect(departments.body.items.map((d: { code: string }) => d.code).sort()).toEqual(['AID', 'ENG']);
  });

  it('skills module reads catalog, targets and gap analysis', async () => {
    const skills = await request(app)
      .get('/api/skills?pageSize=25')
      .set('Cookie', managerCookie);
    expect(skills.status).toBe(200);
    expect(skills.body.items.length).toBeGreaterThanOrEqual(2);
    expect(skills.body.items[0]).toHaveProperty('activeEmployeeCount');

    const targets = await request(app)
      .get(`/api/departments/${engDeptId}/skill-targets`)
      .set('Cookie', managerCookie);
    expect(targets.status).toBe(200);
    expect(targets.body.items).toHaveLength(2);

    const analysis = await request(app)
      .get(`/api/departments/${engDeptId}/skills/analysis`)
      .set('Cookie', managerCookie);
    expect(analysis.status).toBe(200);
    expect(analysis.body.department.code).toBe('ENG');

    const analytics = await request(app)
      .get('/api/analytics/skills')
      .set('Cookie', managerCookie);
    expect(analytics.status).toBe(200);
    expect(analytics.body.summary.totalCatalogSkills).toBe(2);
    expect(Array.isArray(analytics.body.largestSkillGaps)).toBe(true);

    // Employees cannot read org-wide skills analytics.
    const forbidden = await request(app)
      .get('/api/analytics/skills')
      .set('Cookie', employeeCookie);
    expect(forbidden.status).toBe(403);
  });

  it('growth module creates goals, adds milestones and flips status', async () => {
    const created = await request(app)
      .post('/api/goals')
      .set('Cookie', managerCookie)
      .set(csrf)
      .send({
        employeeId: devEmpId,
        targetSkillId: tsSkillId,
        title: 'Lead the reliability guild',
        description: 'Run the incident review programme.',
        dueDate: isoDaysAgo(-45),
      });
    expect(created.status).toBe(201);
    // Create returns the persisted goal row; the enriched (joined) shape is read
    // from the list endpoint, which is what the page renders.
    expect(created.body.goal.title).toBe('Lead the reliability guild');
    expect(created.body.goal.employeeId).toBe(devEmpId);

    const newGoalId = created.body.goal.id;
    const milestoneRes = await request(app)
      .post(`/api/goals/${newGoalId}/milestones`)
      .set('Cookie', managerCookie)
      .set(csrf)
      .send({ title: 'Publish incident rubric', notes: '', sortOrder: 1 });
    expect([200, 201]).toContain(milestoneRes.status);

    const list = await request(app)
      .get(`/api/goals?employeeId=${devEmpId}&pageSize=100`)
      .set('Cookie', managerCookie);
    expect(list.status).toBe(200);
    expect(list.body.items.length).toBeGreaterThanOrEqual(2);
    expect(list.body.items.every((g: { employeeName: string }) => g.employeeName === 'Kabir Developer')).toBe(true);

    const toggle = await request(app)
      .patch(`/api/goals/${goalId}/milestones/${milestoneId}`)
      .set('Cookie', managerCookie)
      .set(csrf)
      .send({ isCompleted: true });
    expect([200, 201]).toContain(toggle.status);

    // Complete any remaining milestones on this goal so it can be finished.
    const milestonesRes = await request(app)
      .get(`/api/goals/${goalId}/milestones`)
      .set('Cookie', managerCookie);
    expect(milestonesRes.status).toBe(200);
    for (const ms of milestonesRes.body.items as Array<{ id: number; isCompleted: boolean }>) {
      if (!ms.isCompleted) {
        const completeMs = await request(app)
          .patch(`/api/goals/${goalId}/milestones/${ms.id}`)
          .set('Cookie', managerCookie)
          .set(csrf)
          .send({ isCompleted: true });
        expect([200, 201]).toContain(completeMs.status);
      }
    }

    // Completing a goal requires every milestone to be complete.
    const patched = await request(app)
      .patch(`/api/goals/${goalId}`)
      .set('Cookie', managerCookie)
      .set(csrf)
      .send({ status: 'completed' });
    expect(patched.status).toBe(200);
    expect(patched.body.goal.status).toBe('completed');
  });

  it('workload module covers tasks, check-ins, follow-ups and privacy', async () => {
    const tasks = await request(app)
      .get('/api/tasks?pageSize=50')
      .set('Cookie', managerCookie);
    expect(tasks.status).toBe(200);
    expect(tasks.body.items[0]).toHaveProperty('isOverdue');
    expect(tasks.body.items[0].employeeName).toBe('Kabir Developer');

    const createdTask = await request(app)
      .post('/api/tasks')
      .set('Cookie', managerCookie)
      .set(csrf)
      .send({
        employeeId: devEmpId,
        title: 'Instrument the billing queue',
        projectArea: 'Billing',
        estimatedHours: 6,
        priority: 'medium',
        dueDate: isoDaysAgo(-5),
      });
    expect(createdTask.status).toBe(201);

    const updatedTask = await request(app)
      .patch(`/api/tasks/${createdTask.body.task.id}`)
      .set('Cookie', managerCookie)
      .set(csrf)
      .send({ status: 'completed' });
    expect(updatedTask.status).toBe(200);
    expect(updatedTask.body.task.status).toBe('completed');

    const deletedTask = await request(app)
      .delete(`/api/tasks/${createdTask.body.task.id}`)
      .set('Cookie', managerCookie)
      .set(csrf);
    expect(deletedTask.status).toBe(200);

    // Employees cannot create tasks.
    expect(
      (
        await request(app)
          .post('/api/tasks')
          .set('Cookie', employeeCookie)
          .set(csrf)
          .send({ employeeId: devEmpId, title: 'Nope', estimatedHours: 2 })
      ).status
    ).toBe(403);

    const checkin = await request(app)
      .post('/api/workload/checkins')
      .set('Cookie', employeeCookie)
      .set(csrf)
      .send({
        weekStartDate: '2026-11-30',
        regularHours: 40,
        overtimeHours: 2,
        energyLevel: 3,
        note: 'Steady week',
        privacyLevel: 'aggregate_only',
      });
    expect(checkin.status).toBe(201);
    expect(checkin.body.checkin.employeeId).toBe(devEmpId);

    const checkins = await request(app)
      .get('/api/workload/checkins?pageSize=50')
      .set('Cookie', managerCookie);
    expect(checkins.status).toBe(200);
    expect(checkins.body.items.length).toBeGreaterThan(0);
    expect(checkins.body.items.every((row: { note: string | null }) => row.note !== 'CONFIDENTIAL_FOLLOWUP_NOTE')).toBe(true);

    const followup = await request(app)
      .post('/api/workload/followups')
      .set('Cookie', managerCookie)
      .set(csrf)
      .send({
        employeeId: devEmpId,
        actionType: 'scope_adjustment',
        notes: 'Reduce on-call rotation for one sprint.',
        status: 'planned',
      });
    expect(followup.status).toBe(201);

    expect(
      (
        await request(app)
          .post('/api/workload/followups')
          .set('Cookie', employeeCookie)
          .set(csrf)
          .send({ employeeId: devEmpId, actionType: 'scope_adjustment', notes: 'not allowed' })
      ).status
    ).toBe(403);

    const analytics = await request(app)
      .get('/api/analytics/workload')
      .set('Cookie', managerCookie);
    expect(analytics.status).toBe(200);
    expect(analytics.body.summary).toHaveProperty('utilizationPct');
    expect(analytics.body.workloadDistribution[0]).toHaveProperty('loadBand');
    // Aggregate responses must never leak individual notes.
    expect(JSON.stringify(analytics.body)).not.toContain('PRIVATE_CHECKIN_NOTE');
    expect(JSON.stringify(analytics.body)).not.toContain('CONFIDENTIAL_FOLLOWUP_NOTE');
  });

  it('opportunity module scores matches and converts a gap into a goal', async () => {
    const list = await request(app)
      .get('/api/opportunities?pageSize=50&status=open')
      .set('Cookie', adminCookie);
    expect(list.status).toBe(200);
    expect(list.body.items[0]).toHaveProperty('skills');

    const matches = await request(app)
      .get(`/api/opportunities/matches?opportunityId=${opportunityId}&pageSize=10`)
      .set('Cookie', adminCookie);
    expect(matches.status).toBe(200);
    expect(matches.body.items.length).toBeGreaterThan(0);
    const match =
      matches.body.items.find((row: { employee: { id: number } }) => row.employee.id === aidEmpId) ??
      matches.body.items[0];
    expect(match).toHaveProperty('matchScore');
    expect(match.dimensionBreakdown).toHaveProperty('workloadSuitability');
    expect(Array.isArray(match.missingSkills)).toBe(true);
    expect(match.employeeSkillGaps.length).toBeGreaterThan(0);
    const gapSkillId = match.employeeSkillGaps[0].skillId;

    const converted = await request(app)
      .post(`/api/opportunities/${opportunityId}/growth-goals`)
      .set('Cookie', adminCookie)
      .set(csrf)
      .send({
        employeeId: match.employee.id,
        skillId: gapSkillId,
        title: `Close skill gap for ${match.employee.fullName}`,
      });
    expect(converted.status).toBe(201);
    expect(converted.body.goal.sourceOpportunityId).toBe(opportunityId);

    expect(
      (
        await request(app)
          .post('/api/opportunities')
          .set('Cookie', employeeCookie)
          .set(csrf)
          .send({
            title: 'Employee cannot post',
            opportunityType: 'project',
            departmentId: engDeptId,
            description: 'Should be rejected by RBAC.',
            weeklyHoursRequired: 4,
          })
      ).status
    ).toBe(403);
  });

  it('recognition module creates, moderates and filters the feed', async () => {
    // Managers may only recognise people inside their own department.
    expect(
      (
        await request(app)
          .post('/api/recognitions')
          .set('Cookie', managerCookie)
          .set(csrf)
          .send({
            recipientEmployeeId: aidEmpId,
            category: 'collaboration',
            title: 'Out of department recognition',
            message: 'Should be rejected by manager scope.',
          })
      ).status
    ).toBe(403);

    const created = await request(app)
      .post('/api/recognitions')
      .set('Cookie', managerCookie)
      .set(csrf)
      .send({
        recipientEmployeeId: devEmpId,
        category: 'collaboration',
        title: 'Cross-team rollout support',
        message: 'Unblocked the migration with calm, specific help.',
      });
    expect(created.status).toBe(201);
    // Manager-created recognition is persisted approved and audited; admins can
    // flag or hide it afterwards through the moderation endpoint.
    expect(created.body.recognition.moderationStatus).toBe('approved');

    const approvedFeed = await request(app)
      .get('/api/recognitions?moderationStatus=approved&pageSize=50')
      .set('Cookie', managerCookie);
    expect(approvedFeed.status).toBe(200);
    expect(
      approvedFeed.body.items.every(
        (row: { moderationStatus: string }) => row.moderationStatus === 'approved'
      )
    ).toBe(true);

    // Managers cannot moderate.
    expect(
      (
        await request(app)
          .post(`/api/recognitions/${created.body.recognition.id}/moderate`)
          .set('Cookie', managerCookie)
          .set(csrf)
          .send({ moderationStatus: 'hidden', moderationReason: 'not allowed' })
      ).status
    ).toBe(403);

    const flaggedFeed = await request(app)
      .get('/api/recognitions?moderationStatus=flagged&pageSize=50')
      .set('Cookie', adminCookie);
    expect(flaggedFeed.status).toBe(200);

    const hiddenRequiresReason = await request(app)
      .post(`/api/recognitions/${created.body.recognition.id}/moderate`)
      .set('Cookie', adminCookie)
      .set(csrf)
      .send({ moderationStatus: 'hidden' });
    expect(hiddenRequiresReason.status).toBe(400);

    const hidden = await request(app)
      .post(`/api/recognitions/${created.body.recognition.id}/moderate`)
      .set('Cookie', adminCookie)
      .set(csrf)
      .send({ moderationStatus: 'hidden', moderationReason: 'Duplicate of an existing award.' });
    expect(hidden.status).toBe(200);
    expect(hidden.body.recognition.moderationStatus).toBe('hidden');

    const afterHide = await request(app)
      .get('/api/recognitions?moderationStatus=approved&pageSize=50')
      .set('Cookie', managerCookie);
    expect(
      afterHide.body.items.some((row: { id: number }) => row.id === created.body.recognition.id)
    ).toBe(false);

    // The seeded approved recognition therefore still renders in the feed.
    expect(
      afterHide.body.items.some((row: { id: number }) => row.id === recognitionId)
    ).toBe(true);
  });

  it('audit module paginates, filters and stays admin-only with redacted payloads', async () => {
    const page = await request(app)
      .get('/api/audit-logs?pageSize=2&page=1')
      .set('Cookie', adminCookie);
    expect(page.status).toBe(200);
    expect(page.body.pagination.pageSize).toBe(2);
    expect(page.body.items.length).toBeGreaterThan(0);

    const filtered = await request(app)
      .get('/api/audit-logs?action=update&entityType=employee&pageSize=20')
      .set('Cookie', adminCookie);
    expect(filtered.status).toBe(200);
    expect(filtered.body.items.every((row: { action: string }) => row.action === 'update')).toBe(true);

    const serialized = JSON.stringify(filtered.body);
    expect(serialized).not.toContain('SUPER_SECRET_PASSWORD');
    expect(serialized).not.toContain('PRIVATE_NOTE');

    expect(
      (await request(app).get('/api/audit-logs').set('Cookie', managerCookie)).status
    ).toBe(403);
    expect(
      (await request(app).get('/api/audit-logs').set('Cookie', employeeCookie)).status
    ).toBe(403);
  });
});
