/**
 * Runs the full Vitest suite against a temporary embedded PostgreSQL cluster.
 *
 * The integration suites are skipped unless SQL_* environment variables are
 * present, so this script provides a disposable database instead of depending
 * on a developer's local PostgreSQL install.
 *
 * Usage: npm run test:integration
 */
import 'dotenv/config';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import EmbeddedPostgres from 'embedded-postgres';
import { Client } from 'pg';

// The test suites open pools with host/user/password only, so the cluster must
// listen on the PostgreSQL default port.
const PORT = 5432;
const USER = 'postgres';
const PASSWORD = 'postgres';
const DATABASE = 'karyasetu_test';
const DATA_DIR = path.resolve(process.cwd(), '.tmp/embedded-postgres');
const MIGRATION_DIR = path.resolve(process.cwd(), 'drizzle');

function migrationSql(): string {
  const files = fs
    .readdirSync(MIGRATION_DIR)
    .filter((file) => /^\d+.*\.sql$/.test(file))
    .sort();

  if (files.length === 0) {
    throw new Error('No SQL migrations found in ./drizzle.');
  }

  return files
    .map((file) =>
      fs
        .readFileSync(path.join(MIGRATION_DIR, file), 'utf8')
        .replaceAll('--> statement-breakpoint', '')
    )
    .join('\n');
}

function runVitest(env: NodeJS.ProcessEnv): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.platform === 'win32' ? 'npx.cmd' : 'npx',
      ['vitest', 'run', '--reporter=verbose', ...process.argv.slice(2)],
      { stdio: 'inherit', env, shell: process.platform === 'win32' }
    );
    child.on('error', reject);
    child.on('close', (code) => resolve(code ?? 1));
  });
}

function assertPortFree(port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') {
        reject(
          new Error(
            `Port ${port} is already in use. Stop the local PostgreSQL or development database ` +
              '(for example the embedded dev cluster) before running the integration suite.'
          )
        );
        return;
      }
      reject(error);
    });
    server.once('listening', () => server.close(() => resolve()));
    server.listen(port, '127.0.0.1');
  });
}

async function main(): Promise<void> {
  await assertPortFree(PORT);
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
  fs.mkdirSync(DATA_DIR, { recursive: true });

  const postgres = new EmbeddedPostgres({
    databaseDir: DATA_DIR,
    user: USER,
    password: PASSWORD,
    port: PORT,
    persistent: false,
    onLog: () => {},
    onError: (message) => console.error('[embedded-postgres]', message),
  });

  let exitCode = 1;
  try {
    await postgres.initialise();
    await postgres.start();
    await postgres.createDatabase(DATABASE);

    const client = new Client({
      host: 'localhost',
      port: PORT,
      user: USER,
      password: PASSWORD,
      database: DATABASE,
    });
    await client.connect();
    const sql = migrationSql();
    console.log('[test-harness] Migration SQL length:', sql.length);
    console.log('[test-harness] Contains pending_approval:', sql.includes('pending_approval'));
    await client.query(sql);
    // Verify
    const colCheck = await client.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'pending_approval'");
    console.log('[test-harness] pending_approval column exists:', colCheck.rows.length > 0);
    await client.end();

    exitCode = await runVitest({
      ...process.env,
      NODE_ENV: 'test',
      // Keep test output readable; individual suites set LOG_LEVEL when they
      // assert on log output.
      LOG_LEVEL: process.env.LOG_LEVEL ?? 'error',
      SQL_HOST: 'localhost',
      SQL_DB_NAME: DATABASE,
      SQL_USER: USER,
      SQL_PASSWORD: PASSWORD,
      SQL_ADMIN_USER: USER,
      SQL_ADMIN_PASSWORD: PASSWORD,
    });
  } finally {
    try {
      await postgres.stop();
    } catch (error) {
      console.error('[embedded-postgres] failed to stop cleanly:', error);
    }
    fs.rmSync(DATA_DIR, { recursive: true, force: true });
  }

  process.exit(exitCode);
}

main().catch((error) => {
  console.error('Integration test harness failed:', error);
  process.exit(1);
});
