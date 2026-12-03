import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// ============================================================================
// PostgreSQL Enums
// ============================================================================

export const userRoleEnum = pgEnum('user_role', ['admin', 'manager', 'employee']);

export const employmentStatusEnum = pgEnum('employment_status', [
  'active',
  'on_leave',
  'archived',
]);

export const skillCategoryEnum = pgEnum('skill_category', [
  'Engineering',
  'Product',
  'Design',
  'Data',
  'Leadership',
  'Operations',
]);

export const goalStatusEnum = pgEnum('goal_status', [
  'not_started',
  'in_progress',
  'completed',
  'paused',
]);

export const taskPriorityEnum = pgEnum('task_priority', [
  'low',
  'medium',
  'high',
  'critical',
]);

export const taskStatusEnum = pgEnum('task_status', [
  'assigned',
  'in_progress',
  'completed',
]);

export const checkinPrivacyEnum = pgEnum('checkin_privacy', [
  'aggregate_only',
  'manager_visible',
]);

export const followupActionEnum = pgEnum('followup_action_type', [
  'task_rebalance',
  'scope_adjustment',
  'checkin_meeting',
  'recovery_time',
]);

export const followupStatusEnum = pgEnum('followup_status', [
  'planned',
  'in_progress',
  'completed',
]);

export const opportunityTypeEnum = pgEnum('opportunity_type', [
  'role',
  'project',
  'mentorship',
]);

export const opportunityStatusEnum = pgEnum('opportunity_status', [
  'open',
  'filled',
  'closed',
]);

export const requirementTypeEnum = pgEnum('requirement_type', [
  'required',
  'preferred',
]);

export const recognitionCategoryEnum = pgEnum('recognition_category', [
  'delivery_impact',
  'technical_craft',
  'collaboration',
  'mentorship',
  'innovation',
]);

export const moderationStatusEnum = pgEnum('moderation_status', [
  'approved',
  'flagged',
  'hidden',
]);

export const auditEntityTypeEnum = pgEnum('audit_entity_type', [
  'employee',
  'department',
  'skill',
  'department_skill_target',
  'employee_skill',
  'goal',
  'milestone',
  'workload_task',
  'workload_checkin',
  'workload_followup',
  'opportunity',
  'recognition',
  'user',
  'auth',
]);

export const auditActionEnum = pgEnum('audit_action', [
  'create',
  'update',
  'archive',
  'restore',
  'delete',
  'moderate',
  'login',
  'logout',
  'bootstrap',
]);

// ============================================================================
// 4 & 5. Employee Management (Departments & Employees)
// ============================================================================

export const departments = pgTable('departments', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  code: text('code').notNull().unique(),
  description: text('description').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const employees = pgTable(
  'employees',
  {
    id: serial('id').primaryKey(),
    employeeCode: text('employee_code').notNull().unique(),
    fullName: text('full_name').notNull(),
    email: text('email').notNull().unique(),
    phone: text('phone').notNull().default(''),
    location: text('location').notNull().default(''),
    departmentId: integer('department_id')
      .notNull()
      .references(() => departments.id, { onDelete: 'restrict' }),
    designation: text('designation').notNull(),
    joiningDate: date('joining_date').notNull(),
    employmentStatus: employmentStatusEnum('employment_status')
      .notNull()
      .default('active'),
    weeklyCapacityHours: integer('weekly_capacity_hours').notNull().default(40),
    avatarUrl: text('avatar_url'),
    bio: text('bio').notNull().default(''),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('employees_department_id_idx').on(table.departmentId),
    index('employees_status_idx').on(table.employmentStatus),
    index('employees_joining_date_idx').on(table.joiningDate),
    check(
      'employees_weekly_capacity_chk',
      sql`${table.weeklyCapacityHours} > 0 AND ${table.weeklyCapacityHours} <= 80`
    ),
  ]
);

// ============================================================================
// 1, 2 & 3. Authentication & Append-Only Audit
// ============================================================================

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    email: text('email').notNull().unique(),
    fullName: text('full_name').notNull(),
    passwordHash: text('password_hash').notNull(),
    role: userRoleEnum('role').notNull().default('employee'),
    employeeId: integer('employee_id')
      .unique()
      .references(() => employees.id, { onDelete: 'set null' }),
    isActive: boolean('is_active').notNull().default(true),
    pendingApproval: boolean('pending_approval').notNull().default(false),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('users_role_idx').on(table.role),
    index('users_employee_id_idx').on(table.employeeId),
  ]
);

export const userSessions = pgTable(
  'user_sessions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('user_sessions_user_id_idx').on(table.userId),
    index('user_sessions_expires_at_idx').on(table.expiresAt),
  ]
);

// One-time, hashed password reset grants issued by an administrator.
export const passwordResetTokens = pgTable(
  'password_reset_tokens',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdByUserId: integer('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('password_reset_tokens_user_id_idx').on(table.userId),
    index('password_reset_tokens_expires_at_idx').on(table.expiresAt),
  ]
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actorUserId: integer('actor_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    actorEmail: text('actor_email').notNull(),
    actorRole: text('actor_role').notNull(),
    entityType: auditEntityTypeEnum('entity_type').notNull(),
    entityId: integer('entity_id'),
    entityLabel: text('entity_label').notNull(),
    action: auditActionEnum('action').notNull(),
    changesJson: jsonb('changes_json')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('audit_logs_entity_idx').on(table.entityType, table.entityId),
    index('audit_logs_actor_idx').on(table.actorUserId),
    index('audit_logs_created_at_idx').on(table.createdAt),
  ]
);

// ============================================================================
// 6, 7 & 8. Skills Intelligence
// ============================================================================

export const skillsCatalog = pgTable(
  'skills_catalog',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull().unique(),
    category: skillCategoryEnum('category').notNull(),
    description: text('description').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('skills_catalog_category_idx').on(table.category)]
);

export const departmentSkillTargets = pgTable(
  'department_skill_targets',
  {
    id: serial('id').primaryKey(),
    departmentId: integer('department_id')
      .notNull()
      .references(() => departments.id, { onDelete: 'cascade' }),
    skillId: integer('skill_id')
      .notNull()
      .references(() => skillsCatalog.id, { onDelete: 'cascade' }),
    targetProficiency: integer('target_proficiency').notNull(),
    targetCoveragePct: integer('target_coverage_pct').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('dept_skill_targets_dept_skill_uq').on(
      table.departmentId,
      table.skillId
    ),
    check(
      'dept_skill_targets_proficiency_chk',
      sql`${table.targetProficiency} >= 1 AND ${table.targetProficiency} <= 5`
    ),
    check(
      'dept_skill_targets_coverage_chk',
      sql`${table.targetCoveragePct} >= 0 AND ${table.targetCoveragePct} <= 100`
    ),
  ]
);

export const employeeSkills = pgTable(
  'employee_skills',
  {
    id: serial('id').primaryKey(),
    employeeId: integer('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    skillId: integer('skill_id')
      .notNull()
      .references(() => skillsCatalog.id, { onDelete: 'cascade' }),
    proficiencyLevel: integer('proficiency_level').notNull(),
    yearsExperience: numeric('years_experience', { precision: 4, scale: 1 })
      .notNull()
      .default('0.0'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('employee_skills_emp_skill_uq').on(
      table.employeeId,
      table.skillId
    ),
    index('employee_skills_skill_id_idx').on(table.skillId),
    check(
      'employee_skills_proficiency_chk',
      sql`${table.proficiencyLevel} >= 1 AND ${table.proficiencyLevel} <= 5`
    ),
    check(
      'employee_skills_years_chk',
      sql`${table.yearsExperience} >= 0`
    ),
  ]
);

// ============================================================================
// 14 & 15. Internal Talent Opportunity Matcher
// (Declared before development_goals so source_opportunity_id references cleanly)
// ============================================================================

export const internalOpportunities = pgTable(
  'internal_opportunities',
  {
    id: serial('id').primaryKey(),
    title: text('title').notNull(),
    opportunityType: opportunityTypeEnum('opportunity_type').notNull(),
    departmentId: integer('department_id')
      .notNull()
      .references(() => departments.id, { onDelete: 'restrict' }),
    description: text('description').notNull(),
    weeklyHoursRequired: integer('weekly_hours_required').notNull(),
    startDate: date('start_date'),
    status: opportunityStatusEnum('status').notNull().default('open'),
    createdByUserId: integer('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('internal_opportunities_dept_status_idx').on(
      table.departmentId,
      table.status
    ),
    check(
      'internal_opportunities_hours_chk',
      sql`${table.weeklyHoursRequired} > 0 AND ${table.weeklyHoursRequired} <= 60`
    ),
  ]
);

export const opportunitySkills = pgTable(
  'opportunity_skills',
  {
    id: serial('id').primaryKey(),
    opportunityId: integer('opportunity_id')
      .notNull()
      .references(() => internalOpportunities.id, { onDelete: 'cascade' }),
    skillId: integer('skill_id')
      .notNull()
      .references(() => skillsCatalog.id, { onDelete: 'cascade' }),
    minProficiency: integer('min_proficiency').notNull(),
    requirementType: requirementTypeEnum('requirement_type')
      .notNull()
      .default('required'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('opportunity_skills_opp_skill_uq').on(
      table.opportunityId,
      table.skillId
    ),
    index('opportunity_skills_skill_id_idx').on(table.skillId),
    check(
      'opportunity_skills_min_prof_chk',
      sql`${table.minProficiency} >= 1 AND ${table.minProficiency} <= 5`
    ),
  ]
);

// ============================================================================
// 9 & 10. Growth Plans (Development Goals & Learning Milestones)
// ============================================================================

export const developmentGoals = pgTable(
  'development_goals',
  {
    id: serial('id').primaryKey(),
    employeeId: integer('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    targetSkillId: integer('target_skill_id').references(
      () => skillsCatalog.id,
      { onDelete: 'set null' }
    ),
    sourceOpportunityId: integer('source_opportunity_id').references(
      () => internalOpportunities.id,
      { onDelete: 'set null' }
    ),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    status: goalStatusEnum('status').notNull().default('not_started'),
    progressPct: integer('progress_pct').notNull().default(0),
    dueDate: date('due_date'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('development_goals_employee_id_idx').on(table.employeeId),
    index('development_goals_status_idx').on(table.status),
    index('development_goals_target_skill_idx').on(table.targetSkillId),
    check(
      'development_goals_progress_chk',
      sql`${table.progressPct} >= 0 AND ${table.progressPct} <= 100`
    ),
  ]
);

export const learningMilestones = pgTable(
  'learning_milestones',
  {
    id: serial('id').primaryKey(),
    goalId: integer('goal_id')
      .notNull()
      .references(() => developmentGoals.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    notes: text('notes').notNull().default(''),
    isCompleted: boolean('is_completed').notNull().default(false),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('learning_milestones_goal_id_idx').on(table.goalId)]
);

// ============================================================================
// 11, 12 & 13. Workforce Pulse & Workload Balance
// ============================================================================

export const workloadTasks = pgTable(
  'workload_tasks',
  {
    id: serial('id').primaryKey(),
    employeeId: integer('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    projectArea: text('project_area').notNull().default(''),
    estimatedHours: numeric('estimated_hours', { precision: 5, scale: 1 }).notNull(),
    priority: taskPriorityEnum('priority').notNull().default('medium'),
    status: taskStatusEnum('status').notNull().default('assigned'),
    dueDate: date('due_date'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('workload_tasks_employee_status_idx').on(table.employeeId, table.status),
    check('workload_tasks_hours_chk', sql`${table.estimatedHours} >= 0`),
  ]
);

export const workloadCheckins = pgTable(
  'workload_checkins',
  {
    id: serial('id').primaryKey(),
    employeeId: integer('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    weekStartDate: date('week_start_date').notNull(),
    regularHours: numeric('regular_hours', { precision: 5, scale: 1 }).notNull(),
    overtimeHours: numeric('overtime_hours', { precision: 5, scale: 1 })
      .notNull()
      .default('0.0'),
    energyLevel: integer('energy_level').notNull(),
    note: text('note'),
    privacyLevel: checkinPrivacyEnum('privacy_level')
      .notNull()
      .default('aggregate_only'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('workload_checkins_emp_week_uq').on(
      table.employeeId,
      table.weekStartDate
    ),
    index('workload_checkins_week_idx').on(table.weekStartDate),
    check('workload_checkins_regular_chk', sql`${table.regularHours} >= 0`),
    check('workload_checkins_overtime_chk', sql`${table.overtimeHours} >= 0`),
    check(
      'workload_checkins_energy_chk',
      sql`${table.energyLevel} >= 1 AND ${table.energyLevel} <= 5`
    ),
  ]
);

export const workloadFollowups = pgTable(
  'workload_followups',
  {
    id: serial('id').primaryKey(),
    employeeId: integer('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    managerUserId: integer('manager_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    actionType: followupActionEnum('action_type').notNull(),
    notes: text('notes').notNull(),
    status: followupStatusEnum('status').notNull().default('planned'),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('workload_followups_employee_status_idx').on(
      table.employeeId,
      table.status
    ),
  ]
);

// ============================================================================
// 16. Contribution & Recognition Hub
// ============================================================================

export const recognitions = pgTable(
  'recognitions',
  {
    id: serial('id').primaryKey(),
    recipientEmployeeId: integer('recipient_employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    nominatorUserId: integer('nominator_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    category: recognitionCategoryEnum('category').notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    relatedGoalId: integer('related_goal_id').references(
      () => developmentGoals.id,
      { onDelete: 'set null' }
    ),
    relatedTaskId: integer('related_task_id').references(() => workloadTasks.id, {
      onDelete: 'set null',
    }),
    moderationStatus: moderationStatusEnum('moderation_status')
      .notNull()
      .default('approved'),
    moderatedByUserId: integer('moderated_by_user_id').references(
      () => users.id,
      { onDelete: 'set null' }
    ),
    moderationReason: text('moderation_reason'),
    moderatedAt: timestamp('moderated_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('recognitions_recipient_idx').on(table.recipientEmployeeId),
    index('recognitions_moderation_idx').on(table.moderationStatus),
    index('recognitions_category_idx').on(table.category),
  ]
);

// ============================================================================
// Drizzle Relational Definitions
// ============================================================================

export const departmentsRelations = relations(departments, ({ many }) => ({
  employees: many(employees),
  skillTargets: many(departmentSkillTargets),
  opportunities: many(internalOpportunities),
}));

export const employeesRelations = relations(employees, ({ one, many }) => ({
  department: one(departments, {
    fields: [employees.departmentId],
    references: [departments.id],
  }),
  userAccount: one(users, {
    fields: [employees.id],
    references: [users.employeeId],
  }),
  skills: many(employeeSkills),
  developmentGoals: many(developmentGoals),
  workloadTasks: many(workloadTasks),
  workloadCheckins: many(workloadCheckins),
  workloadFollowups: many(workloadFollowups),
  recognitionsReceived: many(recognitions),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  employee: one(employees, {
    fields: [users.employeeId],
    references: [employees.id],
  }),
  sessions: many(userSessions),
  auditLogs: many(auditLogs),
  createdOpportunities: many(internalOpportunities),
  followupsManaged: many(workloadFollowups),
  recognitionsNominated: many(recognitions, { relationName: 'nominator' }),
  recognitionsModerated: many(recognitions, { relationName: 'moderator' }),
}));

export const userSessionsRelations = relations(userSessions, ({ one }) => ({
  user: one(users, {
    fields: [userSessions.userId],
    references: [users.id],
  }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  actor: one(users, {
    fields: [auditLogs.actorUserId],
    references: [users.id],
  }),
}));

export const skillsCatalogRelations = relations(skillsCatalog, ({ many }) => ({
  departmentTargets: many(departmentSkillTargets),
  employeeSkills: many(employeeSkills),
  opportunityRequirements: many(opportunitySkills),
  developmentGoals: many(developmentGoals),
}));

export const departmentSkillTargetsRelations = relations(
  departmentSkillTargets,
  ({ one }) => ({
    department: one(departments, {
      fields: [departmentSkillTargets.departmentId],
      references: [departments.id],
    }),
    skill: one(skillsCatalog, {
      fields: [departmentSkillTargets.skillId],
      references: [skillsCatalog.id],
    }),
  })
);

export const employeeSkillsRelations = relations(employeeSkills, ({ one }) => ({
  employee: one(employees, {
    fields: [employeeSkills.employeeId],
    references: [employees.id],
  }),
  skill: one(skillsCatalog, {
    fields: [employeeSkills.skillId],
    references: [skillsCatalog.id],
  }),
}));

export const internalOpportunitiesRelations = relations(
  internalOpportunities,
  ({ one, many }) => ({
    department: one(departments, {
      fields: [internalOpportunities.departmentId],
      references: [departments.id],
    }),
    createdBy: one(users, {
      fields: [internalOpportunities.createdByUserId],
      references: [users.id],
    }),
    skills: many(opportunitySkills),
    derivedGoals: many(developmentGoals),
  })
);

export const opportunitySkillsRelations = relations(
  opportunitySkills,
  ({ one }) => ({
    opportunity: one(internalOpportunities, {
      fields: [opportunitySkills.opportunityId],
      references: [internalOpportunities.id],
    }),
    skill: one(skillsCatalog, {
      fields: [opportunitySkills.skillId],
      references: [skillsCatalog.id],
    }),
  })
);

export const developmentGoalsRelations = relations(
  developmentGoals,
  ({ one, many }) => ({
    employee: one(employees, {
      fields: [developmentGoals.employeeId],
      references: [employees.id],
    }),
    targetSkill: one(skillsCatalog, {
      fields: [developmentGoals.targetSkillId],
      references: [skillsCatalog.id],
    }),
    sourceOpportunity: one(internalOpportunities, {
      fields: [developmentGoals.sourceOpportunityId],
      references: [internalOpportunities.id],
    }),
    milestones: many(learningMilestones),
    recognitions: many(recognitions),
  })
);

export const learningMilestonesRelations = relations(
  learningMilestones,
  ({ one }) => ({
    goal: one(developmentGoals, {
      fields: [learningMilestones.goalId],
      references: [developmentGoals.id],
    }),
  })
);

export const workloadTasksRelations = relations(
  workloadTasks,
  ({ one, many }) => ({
    employee: one(employees, {
      fields: [workloadTasks.employeeId],
      references: [employees.id],
    }),
    recognitions: many(recognitions),
  })
);

export const workloadCheckinsRelations = relations(
  workloadCheckins,
  ({ one }) => ({
    employee: one(employees, {
      fields: [workloadCheckins.employeeId],
      references: [employees.id],
    }),
  })
);

export const workloadFollowupsRelations = relations(
  workloadFollowups,
  ({ one }) => ({
    employee: one(employees, {
      fields: [workloadFollowups.employeeId],
      references: [employees.id],
    }),
    manager: one(users, {
      fields: [workloadFollowups.managerUserId],
      references: [users.id],
    }),
  })
);

export const recognitionsRelations = relations(recognitions, ({ one }) => ({
  recipient: one(employees, {
    fields: [recognitions.recipientEmployeeId],
    references: [employees.id],
  }),
  nominator: one(users, {
    fields: [recognitions.nominatorUserId],
    references: [users.id],
    relationName: 'nominator',
  }),
  moderator: one(users, {
    fields: [recognitions.moderatedByUserId],
    references: [users.id],
    relationName: 'moderator',
  }),
  relatedGoal: one(developmentGoals, {
    fields: [recognitions.relatedGoalId],
    references: [developmentGoals.id],
  }),
  relatedTask: one(workloadTasks, {
    fields: [recognitions.relatedTaskId],
    references: [workloadTasks.id],
  }),
}));
