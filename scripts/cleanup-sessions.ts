/**
 * Deletes expired/revoked sessions older than the retention window.
 * Active sessions are never touched.
 *
 * Usage: npm run db:cleanup-sessions [graceDays]
 * Defaults to SESSION_RETENTION_DAYS (7) when no argument is given.
 */
import 'dotenv/config';
import { closePool, db } from '../src/db/index.ts';
import { cleanupStaleSessions } from '../src/server/services/authService.ts';
import { loadRuntimeConfig } from '../src/server/config/env.ts';
import { logEvent } from '../src/server/utils/logger.ts';

async function main(): Promise<void> {
  loadRuntimeConfig();

  const argument = process.argv[2];
  const configured = argument ?? process.env.SESSION_RETENTION_DAYS ?? '7';
  const graceDays = Number(configured);

  if (!Number.isFinite(graceDays) || graceDays < 0) {
    throw new Error('Retention window must be a non-negative number of days.');
  }

  const { deleted } = await cleanupStaleSessions(db, { graceDays });
  logEvent('info', 'session_cleanup', { deleted, graceDays });
}

main()
  .catch((error) => {
    logEvent('error', 'session_cleanup_failed', { error });
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
