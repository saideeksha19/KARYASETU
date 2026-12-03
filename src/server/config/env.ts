/**
 * Runtime configuration for KARYASETU.
 *
 * Missing database configuration is fatal in production and only a warning in
 * development, so that the frontend shell can run without a database during
 * local UI work.
 */

export interface DatabaseConfig {
  host: string | undefined;
  port: number | undefined;
  database: string | undefined;
  user: string | undefined;
  password: string | undefined;
  ssl: boolean;
  maxPoolSize: number;
}

export interface RuntimeConfig {
  nodeEnv: string;
  isProduction: boolean;
  port: number;
  host: string;
  database: DatabaseConfig;
}

const REQUIRED_DATABASE_VARS = [
  'SQL_HOST',
  'SQL_DB_NAME',
  'SQL_USER',
  'SQL_PASSWORD',
] as const;

const DEFAULT_PORT = 3000;

function parseInteger(
  value: string | undefined,
  min: number,
  max: number
): number | undefined {
  if (value === undefined || value.trim() === '') {
    return undefined;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    return undefined;
  }
  return parsed;
}

export function resolveDatabaseConfig(): DatabaseConfig {
  const maxPoolSize = parseInteger(process.env.DB_POOL_MAX, 1, 100) ?? 10;

  return {
    host: process.env.SQL_HOST?.trim() || undefined,
    port: parseInteger(process.env.SQL_PORT, 1, 65535),
    database: process.env.SQL_DB_NAME?.trim() || undefined,
    user: process.env.SQL_USER?.trim() || undefined,
    password: process.env.SQL_PASSWORD || undefined,
    ssl: process.env.SQL_SSL === 'true',
    maxPoolSize,
  };
}

export function isProductionRuntime(): boolean {
  return (
    process.env.NODE_ENV === 'production' ||
    process.argv.includes('--production')
  );
}

export function isDatabaseConfigured(): boolean {
  return REQUIRED_DATABASE_VARS.every((name) => Boolean(process.env[name]));
}

/**
 * Returns a list of human-readable problems. Values are never included so that
 * credentials cannot leak into logs.
 */
export function collectConfigurationProblems(): string[] {
  const problems: string[] = [];

  for (const name of REQUIRED_DATABASE_VARS) {
    if (!process.env[name]) {
      problems.push(`${name} is not set.`);
    }
  }

  // PORT=0 is treated as "use the default port" by the listener.
  if (parseInteger(process.env.PORT, 0, 65535) === undefined && process.env.PORT !== undefined) {
    problems.push('PORT must be a TCP port between 0 and 65535 when set.');
  }

  if (
    process.env.SQL_PORT !== undefined &&
    parseInteger(process.env.SQL_PORT, 1, 65535) === undefined
  ) {
    problems.push('SQL_PORT must be a TCP port between 1 and 65535 when set.');
  }

  if (
    process.env.DB_POOL_MAX !== undefined &&
    parseInteger(process.env.DB_POOL_MAX, 1, 100) === undefined
  ) {
    problems.push('DB_POOL_MAX must be an integer between 1 and 100 when set.');
  }

  if (
    process.env.SQL_SSL !== undefined &&
    process.env.SQL_SSL !== 'true' &&
    process.env.SQL_SSL !== 'false'
  ) {
    problems.push('SQL_SSL must be either "true" or "false" when set.');
  }

  return problems;
}

export function loadRuntimeConfig(): RuntimeConfig {
  const isProduction = isProductionRuntime();
  const database = resolveDatabaseConfig();
  const problems = collectConfigurationProblems();

  if (problems.length > 0) {
    const message = `KARYASETU configuration problems:\n- ${problems.join('\n- ')}`;

    if (isProduction) {
      throw new Error(message);
    }

    const suffix = isDatabaseConfigured()
      ? '  Development mode: continuing with defaults.'
      : '  Development mode: database-backed API routes will fail until the SQL_* variables are set.';

    console.warn(`${message}\n${suffix}`);
  }

  return {
    nodeEnv: isProduction ? 'production' : (process.env.NODE_ENV ?? 'development'),
    isProduction,
    port:
      parseInteger(process.env.PORT, 1, 65535) ?? DEFAULT_PORT,
    host: process.env.HOST?.trim() || '0.0.0.0',
    database,
  };
}
