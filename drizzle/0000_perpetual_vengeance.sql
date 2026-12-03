CREATE TYPE "public"."audit_action" AS ENUM('create', 'update', 'archive', 'restore', 'delete', 'moderate', 'login', 'logout', 'bootstrap');--> statement-breakpoint
CREATE TYPE "public"."audit_entity_type" AS ENUM('employee', 'department', 'skill', 'department_skill_target', 'employee_skill', 'goal', 'milestone', 'workload_task', 'workload_checkin', 'workload_followup', 'opportunity', 'recognition', 'user', 'auth');--> statement-breakpoint
CREATE TYPE "public"."checkin_privacy" AS ENUM('aggregate_only', 'manager_visible');--> statement-breakpoint
CREATE TYPE "public"."employment_status" AS ENUM('active', 'on_leave', 'archived');--> statement-breakpoint
CREATE TYPE "public"."followup_action_type" AS ENUM('task_rebalance', 'scope_adjustment', 'checkin_meeting', 'recovery_time');--> statement-breakpoint
CREATE TYPE "public"."followup_status" AS ENUM('planned', 'in_progress', 'completed');--> statement-breakpoint
CREATE TYPE "public"."goal_status" AS ENUM('not_started', 'in_progress', 'completed', 'paused');--> statement-breakpoint
CREATE TYPE "public"."moderation_status" AS ENUM('approved', 'flagged', 'hidden');--> statement-breakpoint
CREATE TYPE "public"."opportunity_status" AS ENUM('open', 'filled', 'closed');--> statement-breakpoint
CREATE TYPE "public"."opportunity_type" AS ENUM('role', 'project', 'mentorship');--> statement-breakpoint
CREATE TYPE "public"."recognition_category" AS ENUM('delivery_impact', 'technical_craft', 'collaboration', 'mentorship', 'innovation');--> statement-breakpoint
CREATE TYPE "public"."requirement_type" AS ENUM('required', 'preferred');--> statement-breakpoint
CREATE TYPE "public"."skill_category" AS ENUM('Engineering', 'Product', 'Design', 'Data', 'Leadership', 'Operations');--> statement-breakpoint
CREATE TYPE "public"."task_priority" AS ENUM('low', 'medium', 'high', 'critical');--> statement-breakpoint
CREATE TYPE "public"."task_status" AS ENUM('assigned', 'in_progress', 'completed');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('admin', 'manager', 'employee');--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"actor_user_id" integer,
	"actor_email" text NOT NULL,
	"actor_role" text NOT NULL,
	"entity_type" "audit_entity_type" NOT NULL,
	"entity_id" integer,
	"entity_label" text NOT NULL,
	"action" "audit_action" NOT NULL,
	"changes_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "department_skill_targets" (
	"id" serial PRIMARY KEY NOT NULL,
	"department_id" integer NOT NULL,
	"skill_id" integer NOT NULL,
	"target_proficiency" integer NOT NULL,
	"target_coverage_pct" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dept_skill_targets_proficiency_chk" CHECK ("department_skill_targets"."target_proficiency" >= 1 AND "department_skill_targets"."target_proficiency" <= 5),
	CONSTRAINT "dept_skill_targets_coverage_chk" CHECK ("department_skill_targets"."target_coverage_pct" >= 0 AND "department_skill_targets"."target_coverage_pct" <= 100)
);
--> statement-breakpoint
CREATE TABLE "departments" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"code" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "departments_name_unique" UNIQUE("name"),
	CONSTRAINT "departments_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "development_goals" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_id" integer NOT NULL,
	"target_skill_id" integer,
	"source_opportunity_id" integer,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"status" "goal_status" DEFAULT 'not_started' NOT NULL,
	"progress_pct" integer DEFAULT 0 NOT NULL,
	"due_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "development_goals_progress_chk" CHECK ("development_goals"."progress_pct" >= 0 AND "development_goals"."progress_pct" <= 100)
);
--> statement-breakpoint
CREATE TABLE "employee_skills" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_id" integer NOT NULL,
	"skill_id" integer NOT NULL,
	"proficiency_level" integer NOT NULL,
	"years_experience" numeric(4, 1) DEFAULT '0.0' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employee_skills_proficiency_chk" CHECK ("employee_skills"."proficiency_level" >= 1 AND "employee_skills"."proficiency_level" <= 5),
	CONSTRAINT "employee_skills_years_chk" CHECK ("employee_skills"."years_experience" >= 0)
);
--> statement-breakpoint
CREATE TABLE "employees" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_code" text NOT NULL,
	"full_name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"location" text DEFAULT '' NOT NULL,
	"department_id" integer NOT NULL,
	"designation" text NOT NULL,
	"joining_date" date NOT NULL,
	"employment_status" "employment_status" DEFAULT 'active' NOT NULL,
	"weekly_capacity_hours" integer DEFAULT 40 NOT NULL,
	"avatar_url" text,
	"bio" text DEFAULT '' NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employees_employee_code_unique" UNIQUE("employee_code"),
	CONSTRAINT "employees_email_unique" UNIQUE("email"),
	CONSTRAINT "employees_weekly_capacity_chk" CHECK ("employees"."weekly_capacity_hours" > 0 AND "employees"."weekly_capacity_hours" <= 80)
);
--> statement-breakpoint
CREATE TABLE "internal_opportunities" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"opportunity_type" "opportunity_type" NOT NULL,
	"department_id" integer NOT NULL,
	"description" text NOT NULL,
	"weekly_hours_required" integer NOT NULL,
	"start_date" date,
	"status" "opportunity_status" DEFAULT 'open' NOT NULL,
	"created_by_user_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "internal_opportunities_hours_chk" CHECK ("internal_opportunities"."weekly_hours_required" > 0 AND "internal_opportunities"."weekly_hours_required" <= 60)
);
--> statement-breakpoint
CREATE TABLE "learning_milestones" (
	"id" serial PRIMARY KEY NOT NULL,
	"goal_id" integer NOT NULL,
	"title" text NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"is_completed" boolean DEFAULT false NOT NULL,
	"completed_at" timestamp with time zone,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "opportunity_skills" (
	"id" serial PRIMARY KEY NOT NULL,
	"opportunity_id" integer NOT NULL,
	"skill_id" integer NOT NULL,
	"min_proficiency" integer NOT NULL,
	"requirement_type" "requirement_type" DEFAULT 'required' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "opportunity_skills_min_prof_chk" CHECK ("opportunity_skills"."min_proficiency" >= 1 AND "opportunity_skills"."min_proficiency" <= 5)
);
--> statement-breakpoint
CREATE TABLE "recognitions" (
	"id" serial PRIMARY KEY NOT NULL,
	"recipient_employee_id" integer NOT NULL,
	"nominator_user_id" integer,
	"category" "recognition_category" NOT NULL,
	"title" text NOT NULL,
	"message" text NOT NULL,
	"related_goal_id" integer,
	"related_task_id" integer,
	"moderation_status" "moderation_status" DEFAULT 'approved' NOT NULL,
	"moderated_by_user_id" integer,
	"moderation_reason" text,
	"moderated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "skills_catalog" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"category" "skill_category" NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "skills_catalog_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "user_sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"full_name" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" "user_role" DEFAULT 'employee' NOT NULL,
	"employee_id" integer,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "users_employee_id_unique" UNIQUE("employee_id")
);
--> statement-breakpoint
CREATE TABLE "workload_checkins" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_id" integer NOT NULL,
	"week_start_date" date NOT NULL,
	"regular_hours" numeric(5, 1) NOT NULL,
	"overtime_hours" numeric(5, 1) DEFAULT '0.0' NOT NULL,
	"energy_level" integer NOT NULL,
	"note" text,
	"privacy_level" "checkin_privacy" DEFAULT 'aggregate_only' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workload_checkins_regular_chk" CHECK ("workload_checkins"."regular_hours" >= 0),
	CONSTRAINT "workload_checkins_overtime_chk" CHECK ("workload_checkins"."overtime_hours" >= 0),
	CONSTRAINT "workload_checkins_energy_chk" CHECK ("workload_checkins"."energy_level" >= 1 AND "workload_checkins"."energy_level" <= 5)
);
--> statement-breakpoint
CREATE TABLE "workload_followups" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_id" integer NOT NULL,
	"manager_user_id" integer,
	"action_type" "followup_action_type" NOT NULL,
	"notes" text NOT NULL,
	"status" "followup_status" DEFAULT 'planned' NOT NULL,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workload_tasks" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_id" integer NOT NULL,
	"title" text NOT NULL,
	"project_area" text DEFAULT '' NOT NULL,
	"estimated_hours" numeric(5, 1) NOT NULL,
	"priority" "task_priority" DEFAULT 'medium' NOT NULL,
	"status" "task_status" DEFAULT 'assigned' NOT NULL,
	"due_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workload_tasks_hours_chk" CHECK ("workload_tasks"."estimated_hours" >= 0)
);
--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "department_skill_targets" ADD CONSTRAINT "department_skill_targets_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "department_skill_targets" ADD CONSTRAINT "department_skill_targets_skill_id_skills_catalog_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills_catalog"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "development_goals" ADD CONSTRAINT "development_goals_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "development_goals" ADD CONSTRAINT "development_goals_target_skill_id_skills_catalog_id_fk" FOREIGN KEY ("target_skill_id") REFERENCES "public"."skills_catalog"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "development_goals" ADD CONSTRAINT "development_goals_source_opportunity_id_internal_opportunities_id_fk" FOREIGN KEY ("source_opportunity_id") REFERENCES "public"."internal_opportunities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_skills" ADD CONSTRAINT "employee_skills_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_skills" ADD CONSTRAINT "employee_skills_skill_id_skills_catalog_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills_catalog"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "internal_opportunities" ADD CONSTRAINT "internal_opportunities_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "internal_opportunities" ADD CONSTRAINT "internal_opportunities_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_milestones" ADD CONSTRAINT "learning_milestones_goal_id_development_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."development_goals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opportunity_skills" ADD CONSTRAINT "opportunity_skills_opportunity_id_internal_opportunities_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."internal_opportunities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opportunity_skills" ADD CONSTRAINT "opportunity_skills_skill_id_skills_catalog_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills_catalog"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recognitions" ADD CONSTRAINT "recognitions_recipient_employee_id_employees_id_fk" FOREIGN KEY ("recipient_employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recognitions" ADD CONSTRAINT "recognitions_nominator_user_id_users_id_fk" FOREIGN KEY ("nominator_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recognitions" ADD CONSTRAINT "recognitions_related_goal_id_development_goals_id_fk" FOREIGN KEY ("related_goal_id") REFERENCES "public"."development_goals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recognitions" ADD CONSTRAINT "recognitions_related_task_id_workload_tasks_id_fk" FOREIGN KEY ("related_task_id") REFERENCES "public"."workload_tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recognitions" ADD CONSTRAINT "recognitions_moderated_by_user_id_users_id_fk" FOREIGN KEY ("moderated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workload_checkins" ADD CONSTRAINT "workload_checkins_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workload_followups" ADD CONSTRAINT "workload_followups_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workload_followups" ADD CONSTRAINT "workload_followups_manager_user_id_users_id_fk" FOREIGN KEY ("manager_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workload_tasks" ADD CONSTRAINT "workload_tasks_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_logs_entity_idx" ON "audit_logs" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "audit_logs_actor_idx" ON "audit_logs" USING btree ("actor_user_id");--> statement-breakpoint
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "dept_skill_targets_dept_skill_uq" ON "department_skill_targets" USING btree ("department_id","skill_id");--> statement-breakpoint
CREATE INDEX "development_goals_employee_id_idx" ON "development_goals" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "development_goals_status_idx" ON "development_goals" USING btree ("status");--> statement-breakpoint
CREATE INDEX "development_goals_target_skill_idx" ON "development_goals" USING btree ("target_skill_id");--> statement-breakpoint
CREATE UNIQUE INDEX "employee_skills_emp_skill_uq" ON "employee_skills" USING btree ("employee_id","skill_id");--> statement-breakpoint
CREATE INDEX "employee_skills_skill_id_idx" ON "employee_skills" USING btree ("skill_id");--> statement-breakpoint
CREATE INDEX "employees_department_id_idx" ON "employees" USING btree ("department_id");--> statement-breakpoint
CREATE INDEX "employees_status_idx" ON "employees" USING btree ("employment_status");--> statement-breakpoint
CREATE INDEX "employees_joining_date_idx" ON "employees" USING btree ("joining_date");--> statement-breakpoint
CREATE INDEX "internal_opportunities_dept_status_idx" ON "internal_opportunities" USING btree ("department_id","status");--> statement-breakpoint
CREATE INDEX "learning_milestones_goal_id_idx" ON "learning_milestones" USING btree ("goal_id");--> statement-breakpoint
CREATE UNIQUE INDEX "opportunity_skills_opp_skill_uq" ON "opportunity_skills" USING btree ("opportunity_id","skill_id");--> statement-breakpoint
CREATE INDEX "opportunity_skills_skill_id_idx" ON "opportunity_skills" USING btree ("skill_id");--> statement-breakpoint
CREATE INDEX "recognitions_recipient_idx" ON "recognitions" USING btree ("recipient_employee_id");--> statement-breakpoint
CREATE INDEX "recognitions_moderation_idx" ON "recognitions" USING btree ("moderation_status");--> statement-breakpoint
CREATE INDEX "recognitions_category_idx" ON "recognitions" USING btree ("category");--> statement-breakpoint
CREATE INDEX "skills_catalog_category_idx" ON "skills_catalog" USING btree ("category");--> statement-breakpoint
CREATE INDEX "user_sessions_user_id_idx" ON "user_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "user_sessions_expires_at_idx" ON "user_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "users_role_idx" ON "users" USING btree ("role");--> statement-breakpoint
CREATE INDEX "users_employee_id_idx" ON "users" USING btree ("employee_id");--> statement-breakpoint
CREATE UNIQUE INDEX "workload_checkins_emp_week_uq" ON "workload_checkins" USING btree ("employee_id","week_start_date");--> statement-breakpoint
CREATE INDEX "workload_checkins_week_idx" ON "workload_checkins" USING btree ("week_start_date");--> statement-breakpoint
CREATE INDEX "workload_followups_employee_status_idx" ON "workload_followups" USING btree ("employee_id","status");--> statement-breakpoint
CREATE INDEX "workload_tasks_employee_status_idx" ON "workload_tasks" USING btree ("employee_id","status");