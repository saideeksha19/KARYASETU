/**
 * Starts KARYASETU in local demo mode using an embedded PostgreSQL instance.
 *
 * - No external database or cloud credentials are required.
 * - Data persists in .tmp/dev-postgres between runs.
 * - On first run, applies migrations, seeds demo data, and creates demo accounts.
 * - Sets DEMO_MODE=true so the UI shows a clear demo indicator.
 *
 * If the KARYASETU embedded PostgreSQL is already running (e.g. from a previous
 * dev session), it is reused instead of starting a duplicate instance. An
 * unrelated PostgreSQL on port 5432 is reported as a diagnostic error.
 *
 * Usage: npm run dev
 */
import 'dotenv/config';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import EmbeddedPostgres from 'embedded-postgres';
import { Client } from 'pg';

const PORT = 5432;
const USER = 'postgres';
const PASSWORD = 'postgres';
const DATABASE = 'karyasetu';
const DATA_DIR = path.resolve(process.cwd(), '.tmp/dev-postgres');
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

/**
 * Returns true if something is listening on the given port.
 */
function isPortOccupied(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') {
        resolve(true);
        return;
      }
      resolve(false);
    });
    server.once('listening', () => server.close(() => resolve(false)));
    server.listen(port, '127.0.0.1');
  });
}

async function databaseExists(client: Client, dbName: string): Promise<boolean> {
  const result = await client.query(
    'SELECT 1 FROM pg_database WHERE datname = $1',
    [dbName]
  );
  return result.rows.length > 0;
}

async function columnExists(client: Client, tableName: string, columnName: string): Promise<boolean> {
  const result = await client.query(
    "SELECT EXISTS (SELECT FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2)",
    [tableName, columnName]
  );
  return result.rows[0].exists;
}

async function tableExists(client: Client, tableName: string): Promise<boolean> {
  const result = await client.query(
    "SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = $1)",
    [tableName]
  );
  return result.rows[0].exists;
}

async function hasRows(client: Client, tableName: string): Promise<boolean> {
  const result = await client.query(`SELECT COUNT(*)::int AS c FROM "${tableName}"`);
  return result.rows[0].c > 0;
}

/**
 * Normalise a filesystem path for comparison (lowercase, forward slashes).
 */
function normalisePath(p: string): string {
  return p.toLowerCase().replace(/\\/g, '/');
}

async function main(): Promise<void> {
  const portOccupied = await isPortOccupied(PORT);

  let reusingRunning = false;
  let postgres: EmbeddedPostgres | null = null;

  if (portOccupied) {
    // Try to verify that the occupant is our own embedded PostgreSQL.
    let dataDir: string | null = null;
    try {
      const testClient = new Client({
        host: 'localhost',
        port: PORT,
        user: USER,
        password: PASSWORD,
        database: 'postgres',
        connectionTimeoutMillis: 5000,
      });
      await testClient.connect();
      const result = await testClient.query("SHOW data_directory");
      dataDir = result.rows[0]?.data_directory ?? null;
      await testClient.end();
    } catch (error) {
      console.error('[dev-local] Port 5432 is occupied but could not connect to verify ownership.');
      console.error('[dev-local] It may be occupied by an unrelated process or PostgreSQL with different credentials.');
      console.error('[dev-local] Please check and resolve manually. Do not kill processes blindly.');
      process.exit(1);
    }

    const expectedDataDir = normalisePath(DATA_DIR);
    const actualDataDir = dataDir ? normalisePath(dataDir) : '';

    if (actualDataDir.includes('.tmp/dev-postgres') || actualDataDir === expectedDataDir) {
      console.log('[dev-local] Port 5432 is occupied by KARYASETU embedded PostgreSQL. Reusing running instance.');
      reusingRunning = true;
    } else {
      console.error('[dev-local] Port 5432 is occupied by an unrelated PostgreSQL instance.');
      console.error(`[dev-local]   Occupant data directory: ${dataDir}`);
      console.error(`[dev-local]   Expected data directory:  ${DATA_DIR}`);
      console.error('[dev-local] Please stop the unrelated instance or change the port. No process was terminated.');
      process.exit(1);
    }
  } else {
    // Port is free — initialise and start embedded PostgreSQL as before.
    const needsInit = !fs.existsSync(DATA_DIR) || fs.readdirSync(DATA_DIR).length === 0;

    postgres = new EmbeddedPostgres({
      databaseDir: DATA_DIR,
      user: USER,
      password: PASSWORD,
      port: PORT,
      persistent: true,
      onLog: () => {},
      onError: (message) => console.error('[embedded-postgres]', message),
    });

    if (needsInit) {
      console.log('[dev-local] Initialising embedded PostgreSQL...');
      fs.mkdirSync(DATA_DIR, { recursive: true });
      await postgres.initialise();
    }

    console.log('[dev-local] Starting embedded PostgreSQL...');
    await postgres.start();
  }

  // Connect to default 'postgres' database to create our database if needed.
  const adminClient = new Client({
    host: 'localhost',
    port: PORT,
    user: USER,
    password: PASSWORD,
    database: 'postgres',
  });
  await adminClient.connect();

  if (!(await databaseExists(adminClient, DATABASE))) {
    console.log(`[dev-local] Creating database ${DATABASE}...`);
    await adminClient.query(`CREATE DATABASE "${DATABASE}"`);
  }
  await adminClient.end();

  // Connect to our database.
  const client = new Client({
    host: 'localhost',
    port: PORT,
    user: USER,
    password: PASSWORD,
    database: DATABASE,
  });
  await client.connect();

  // Verify the connection is healthy.
  try {
    await client.query('SELECT 1');
    console.log('[dev-local] Database connection verified.');
  } catch (error) {
    console.error('[dev-local] Database connection verification failed:', error);
    await client.end().catch(() => {});
    process.exit(1);
  }

  // Apply migrations. On a fresh database apply all; on an existing one apply
  // only the migrations whose markers are missing so we never lose data.
  const usersTableExists = await tableExists(client, 'users');
  if (!usersTableExists) {
    console.log('[dev-local] Applying migrations...');
    await client.query(migrationSql());
    console.log('[dev-local] Migrations applied.');
  } else {
    // Incremental: password_reset_tokens table (0002)
    if (!(await tableExists(client, 'password_reset_tokens'))) {
      console.log('[dev-local] Applying migration 0002_password_reset_tokens...');
      const sql = fs
        .readFileSync(path.join(MIGRATION_DIR, '0002_password_reset_tokens.sql'), 'utf8')
        .replaceAll('--> statement-breakpoint', '');
      await client.query(sql);
    }
    // Incremental: pending_approval column (0003)
    if (!(await columnExists(client, 'users', 'pending_approval'))) {
      console.log('[dev-local] Applying migration 0003_pending_approval...');
      const sql = fs
        .readFileSync(path.join(MIGRATION_DIR, '0003_pending_approval.sql'), 'utf8')
        .replaceAll('--> statement-breakpoint', '');
      await client.query(sql);
    }
    // Incremental: audit_logs trigger (0001) — re-apply idempotently (DROP TRIGGER IF EXISTS)
    if (!(await tableExists(client, 'audit_logs'))) {
      console.log('[dev-local] Applying migration 0001_audit_logs_append_only...');
      const sql = fs
        .readFileSync(path.join(MIGRATION_DIR, '0001_audit_logs_append_only.sql'), 'utf8')
        .replaceAll('--> statement-breakpoint', '');
      await client.query(sql);
    }
    console.log('[dev-local] Database already migrated.');
  }

  // Seed demo data if departments table is empty.
  if (!(await hasRows(client, 'departments'))) {
    console.log('[dev-local] Seeding demo data...');
    const seedEnv = {
      ...process.env,
      SQL_HOST: 'localhost',
      SQL_DB_NAME: DATABASE,
      SQL_USER: USER,
      SQL_PASSWORD: PASSWORD,
      SQL_ADMIN_USER: USER,
      SQL_ADMIN_PASSWORD: PASSWORD,
      NODE_ENV: 'development',
    };
    const seedCode = await new Promise<number>((resolve, reject) => {
      const child = spawn(
        process.platform === 'win32' ? 'npx.cmd' : 'npx',
        ['tsx', 'src/db/seed.ts'],
        { stdio: 'inherit', env: seedEnv, shell: process.platform === 'win32' }
      );
      child.on('error', reject);
      child.on('close', (code) => resolve(code ?? 1));
    });
    if (seedCode !== 0) {
      console.error('[dev-local] Seed failed.');
      await client.end().catch(() => {});
      process.exit(1);
    }
    // The child process has its own connection; keep client open.
  } else {
    console.log('[dev-local] Demo data already present.');
  }

  // Always run demo-seed to ensure demo accounts have correct passwords.
  // demo-seed.ts updates existing accounts (not just creates new ones),
  // so stale password hashes are corrected on every startup.
  console.log('[dev-local] Seeding/refreshing demo accounts...');
  const demoEnv = {
    ...process.env,
    SQL_HOST: 'localhost',
    SQL_DB_NAME: DATABASE,
    SQL_USER: USER,
    SQL_PASSWORD: PASSWORD,
    SQL_ADMIN_USER: USER,
    SQL_ADMIN_PASSWORD: PASSWORD,
    NODE_ENV: 'development',
  };
  const demoCode = await new Promise<number>((resolve, reject) => {
    const child = spawn(
      process.platform === 'win32' ? 'npx.cmd' : 'npx',
      ['tsx', 'src/db/demo-seed.ts'],
      { stdio: 'inherit', env: demoEnv, shell: process.platform === 'win32' }
    );
    child.on('error', reject);
    child.on('close', (code) => resolve(code ?? 1));
  });
  if (demoCode !== 0) {
    console.error('[dev-local] Demo seed failed.');
    await client.end().catch(() => {});
    process.exit(1);
  }
  // The child process has its own connection; keep client open.

  // No client.end() - keep connection open for server spawn

  // Spawn the dev server with env vars.
  const serverEnv = {
    ...process.env,
    NODE_ENV: 'development',
    SQL_HOST: 'localhost',
    SQL_DB_NAME: DATABASE,
    SQL_USER: USER,
    SQL_PASSWORD: PASSWORD,
    SQL_ADMIN_USER: USER,
    SQL_ADMIN_PASSWORD: PASSWORD,
    DEMO_MODE: 'true',
  };

  console.log('[dev-local] Starting KARYASETU dev server...');
  const server = spawn(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['tsx', 'server.ts'],
    { stdio: 'inherit', env: serverEnv, shell: process.platform === 'win32' }
  );

  const shutdown = async () => {
    // Kill the server process and wait for it to exit before stopping PostgreSQL.
    // This ensures the server's own SIGTERM handler runs closePool() first,
    // preventing ECONNRESET when PostgreSQL is stopped.
    server.kill();
    await new Promise<void>((resolve) => {
      server.on('close', () => resolve());
      // Timeout fallback in case the process doesn't exit.
      setTimeout(resolve, 5000);
    });
    // Only stop postgres if we started it ourselves.
    if (postgres) {
      try {
        await postgres.stop();
      } catch {
        // ignore
      }
    }
    process.exit(0);
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  server.on('close', async (code) => {
    // Only stop postgres if we started it ourselves.
    if (postgres) {
      try {
        await postgres.stop();
      } catch {
        // ignore
      }
    }
    process.exit(code ?? 0);
  });
}

main().catch((error) => {
  console.error('[dev-local] Failed:', error);
  process.exit(1);
});