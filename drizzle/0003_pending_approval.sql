-- Account request / administrator approval workflow.
-- `pending_approval = true` marks an account that was self-requested by an
-- employee or manager and is awaiting administrator approval. Such accounts
-- remain inactive until approved.
ALTER TABLE "users" ADD COLUMN "pending_approval" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "users_pending_approval_idx" ON "users" USING btree ("pending_approval");