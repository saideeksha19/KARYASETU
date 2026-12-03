import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { resolveDatabaseConfig } from '../server/config/env.ts';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = (): Pool => {
  if (!global._postgresPool) {
    const config = resolveDatabaseConfig();

    global._postgresPool = new Pool({
      host: config.host,
      port: config.port,
      user: config.user,
      password: config.password,
      database: config.database,
      ssl: config.ssl ? { rejectUnauthorized: true } : undefined,
      max: config.maxPoolSize,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle PostgreSQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();
export const db: NodePgDatabase<typeof schema> = drizzle(pool, { schema });
export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function withTransaction<T>(
  fn: (tx: DbTransaction) => Promise<T>
): Promise<T> {
  return db.transaction(fn);
}

/**
 * Drains the connection pool during graceful shutdown. Safe to call more than
 * once; the cached pool reference is cleared so a restarted process re-creates it.
 */
export async function closePool(): Promise<void> {
  const activePool = global._postgresPool;
  if (!activePool) {
    return;
  }
  global._postgresPool = undefined;
  await activePool.end();
}

export { schema };
