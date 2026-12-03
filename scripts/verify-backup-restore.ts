/**
 * Rehearses the documented PostgreSQL recovery procedure.
 *
 * Requires PostgreSQL client tools (`pg_dump`, `pg_restore`). They are usually
 * installed with the server or a `postgresql-client` package; point PG_BIN at
 * their directory if they are not on PATH.
 *
 * The script starts a throwaway embedded cluster, migrates it, writes sample
 * rows, dumps the database, restores it into a second database and verifies
 * row counts, foreign keys and the audit immutability trigger.
 *
 * Exit codes: 0 = verified, 1 = verification failed, 75 = client tools missing
 * (nothing was verified).
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import EmbeddedPostgres from 'embedded-postgres';
import { Client } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from '../src/db/schema.ts';

const PORT = 5432;
const USER = 'postgres';
const PASSWORD = 'postgres';
const SOURCE_DB = 'karyasetu_backup_source';
const TARGET_DB = 'karyasetu_backup_target';
const DATA_DIR = path.resolve(process.cwd(), '.tmp/backup-postgres');
const DUMP_FILE = path.resolve(process.cwd(), '.tmp/karyasetu.dump');

function findTool(name: string): string | null {
  const candidates = [
    process.env.PG_BIN ? path.join(process.env.PG_BIN, name) : null,
    name,
  ].filter(Boolean) as string[];

  for (const candidate of candidates) {
    const probe = spawnSync(candidate, ['--version'], {
      stdio: 'ignore',
      shell: false,
    });
    if (probe.status === 0) {
      return candidate;
    }
  }
  return null;
}

function migrationSql(): string {
  return fs
    .readdirSync(path.resolve(process.cwd(), 'drizzle'))
    .filter((file) => /^\d+.*\.sql$/.test(file))
    .sort()
    .map((file) =>
      fs
        .readFileSync(path.resolve(process.cwd(), 'drizzle', file), 'utf8')
        .replaceAll('--> statement-breakpoint', '')
    )
    .join('\n');
}

async function main(): Promise<number> {
  const pgDump = findTool('pg_dump');
  const pgRestore = findTool('pg_restore');

  if (!pgDump || !pgRestore) {
    console.log(
      JSON.stringify({
        level: 'warn',
        event: 'backup_restore_verification_skipped',
        reason:
          'pg_dump/pg_restore are not available. Install PostgreSQL client tools or set PG_BIN. Nothing was verified.',
      })
    );
    return 75;
  }

  fs.rmSync(DATA_DIR, { recursive: true, force: true });
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(DUMP_FILE), { recursive: true });

  const postgres = new EmbeddedPostgres({
    databaseDir: DATA_DIR,
    user: USER,
    password: PASSWORD,
    port: PORT,
    persistent: false,
    onLog: () => {},
    onError: (message) => console.error('[embedded-postgres]', message),
  });

  try {
    await postgres.initialise();
    await postgres.start();
    await postgres.createDatabase(SOURCE_DB);

    const source = new Client({
      host: 'localhost',
      port: PORT,
      user: USER,
      password: PASSWORD,
      database: SOURCE_DB,
    });
    await source.connect();
    await source.query(migrationSql());
    const db = drizzle(source, { schema });

    const [department] = await db
      .insert(schema.departments)
      .values({ name: 'Recovery', code: 'RCV', description: 'Backup drill' })
      .returning();
    const [employee] = await db
      .insert(schema.employees)
      .values({
        employeeCode: 'KS-RCV1',
        fullName: 'Recovery Subject',
        email: 'recovery.subject@example.com',
        departmentId: department.id,
        designation: 'Recovery Engineer',
        joiningDate: '2026-01-05',
      })
      .returning();
    await db.insert(schema.auditLogs).values({
      actorEmail: 'drill@karyasetu.local',
      actorRole: 'admin',
      entityType: 'employee',
      entityId: employee.id,
      entityLabel: 'KS-RCV1',
      action: 'create',
      changesJson: { drill: true },
    });
    await source.end();

    const dump = spawnSync(
      pgDump,
      ['--format=custom', '--no-owner', '--no-privileges', '--dbname', `postgresql://${USER}:${PASSWORD}@localhost:${PORT}/${SOURCE_DB}`, '--file', DUMP_FILE],
      { stdio: 'inherit' }
    );
    if (dump.status !== 0) {
      throw new Error('pg_dump failed.');
    }

    await postgres.createDatabase(TARGET_DB);
    const restore = spawnSync(
      pgRestore,
      ['--no-owner', '--no-privileges', '--dbname', `postgresql://${USER}:${PASSWORD}@localhost:${PORT}/${TARGET_DB}`, DUMP_FILE],
      { stdio: 'inherit' }
    );
    if (restore.status !== 0) {
      throw new Error('pg_restore failed.');
    }

    const target = new Client({
      host: 'localhost',
      port: PORT,
      user: USER,
      password: PASSWORD,
      database: TARGET_DB,
    });
    await target.connect();

    const employees = await target.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM employees'
    );
    const audits = await target.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM audit_logs'
    );
    const trigger = await target.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM pg_trigger WHERE tgname = 'audit_logs_append_only'"
    );
    const fk = await target.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM pg_constraint WHERE conname = 'employees_department_id_departments_id_fk'"
    );

    let immutabilityEnforced = false;
    try {
      await target.query("UPDATE audit_logs SET actor_email = 'tampered'");
      await target.query('DELETE FROM audit_logs');
    } catch {
      immutabilityEnforced = true;
    }

    await target.end();

    const checks = {
      employeesRestored: Number(employees.rows[0].count) === 1,
      auditLogsRestored: Number(audits.rows[0].count) === 1,
      triggerRestored: Number(trigger.rows[0].count) === 1,
      foreignKeyRestored: Number(fk.rows[0].count) === 1,
      immutabilityEnforced,
    };

    const passed = Object.values(checks).every(Boolean);
    console.log(
      JSON.stringify({
        level: passed ? 'info' : 'error',
        event: 'backup_restore_verification',
        result: passed ? 'passed' : 'failed',
        checks,
      })
    );
    return passed ? 0 : 1;
  } finally {
    try {
      await postgres.stop();
    } catch (error) {
      console.error('[embedded-postgres] stop failed:', error);
    }
    fs.rmSync(DATA_DIR, { recursive: true, force: true });
    fs.rmSync(DUMP_FILE, { force: true });
  }
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    console.error('Backup/restore verification failed:', error);
    process.exitCode = 1;
  });
