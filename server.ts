import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { closePool, db } from './src/db/index.ts';
import { createApiApp } from './src/server/app.ts';
import {
  isDatabaseConfigured,
  loadRuntimeConfig,
} from './src/server/config/env.ts';
import { cleanupStaleSessions } from './src/server/services/authService.ts';
import { logEvent } from './src/server/utils/logger.ts';

const SESSION_CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000;

async function runSessionCleanup(): Promise<void> {
  if (!isDatabaseConfigured()) {
    return;
  }
  try {
    const retentionDays = Number(process.env.SESSION_RETENTION_DAYS);
    const { deleted } = await cleanupStaleSessions(db, {
      graceDays: Number.isFinite(retentionDays) ? retentionDays : 7,
    });
    if (deleted > 0) {
      logEvent('info', 'session_cleanup', { deleted });
    }
  } catch (error) {
    logEvent('warn', 'session_cleanup_failed', { error });
  }
}

async function startServer() {
  // Fails fast in production when SQL_* configuration is missing.
  const config = loadRuntimeConfig();
  if (config.isProduction) {
    // `npm start` passes --production so it works on every platform. Normalise
    // NODE_ENV so cookie flags and security headers see the real runtime.
    process.env.NODE_ENV = 'production';
  }
  const app = createApiApp();

  if (config.isProduction) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (req, res) => {
      // Only client-side routes fall back to index.html. A missing asset or
      // favicon must stay a 404 instead of being served HTML with a 200.
      if (req.path !== '/' && path.extname(req.path) !== '') {
        res.status(404).type('text/plain').send('Not found');
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
        return;
      }
      res.status(404).send('Production build not found. Run `npm run build` first.');
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(config.port, config.host, () => {
    logEvent('info', 'server_started', {
      port: config.port,
      host: config.host,
      environment: config.nodeEnv,
    });
  });

  // Startup plus a six-hourly sweep; never deletes sessions that are still valid.
  void runSessionCleanup();
  const cleanupTimer = setInterval(
    () => void runSessionCleanup(),
    SESSION_CLEANUP_INTERVAL_MS
  );
  cleanupTimer.unref();

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    clearInterval(cleanupTimer);
    logEvent('info', 'server_shutdown_started', { signal });

    const forceExit = setTimeout(() => {
      console.error('Graceful shutdown timed out; exiting.');
      process.exit(1);
    }, 10_000);
    forceExit.unref();

    server.close(async () => {
      try {
        await closePool();
      } catch (error) {
        console.error('Failed to close the PostgreSQL pool cleanly:', error);
      } finally {
        clearTimeout(forceExit);
        process.exit(0);
      }
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error(
    'Failed to start KARYASETU:',
    err instanceof Error ? err.message : err
  );
  process.exit(1);
});
