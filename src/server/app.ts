import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import { ZodError } from 'zod';
import { db as defaultDb, pool as defaultPool } from '../db/index.ts';
import * as schema from '../db/schema.ts';
import { csrfProtection } from './middleware/auth.ts';
import { createAnalyticsRouter } from './routes/analytics.ts';
import { createAuditLogsRouter } from './routes/auditLogs.ts';
import { createAuthRouter } from './routes/auth.ts';
import { createUsersRouter } from './routes/users.ts';
import { createDepartmentsRouter } from './routes/departments.ts';
import { createEmployeesRouter } from './routes/employees.ts';
import { createGrowthRouter } from './routes/growth.ts';
import { createOpportunitiesRouter } from './routes/opportunities.ts';
import { createRecognitionsRouter } from './routes/recognitions.ts';
import {
  createDepartmentSkillsRouter,
  createEmployeeSkillsRouter,
  createSkillsCatalogRouter,
} from './routes/skills.ts';
import {
  createDepartmentWorkloadRouter,
  createEmployeeWorkloadRouter,
  createTasksRouter,
  createWorkloadRouter,
} from './routes/workload.ts';
import { AppError } from './utils/errors.ts';
import { logEvent, requestLogger } from './utils/logger.ts';
import { formatZodValidationError } from './validation/auth.ts';
import type { RateLimitStore } from './middleware/rateLimit.ts';

export interface CreateAppOptions {
  database?: NodePgDatabase<typeof schema>;
  pgPool?: Pick<Pool, 'query'>;
  mountExtraApiRoutes?: (app: Express) => void;
  /** Shared failure-limit store for login/reset protection. */
  rateLimitStore?: RateLimitStore;
  /** Disable per-request structured logging (tests). */
  enableRequestLogging?: boolean;
}

/**
 * Production-only policy for the built application.
 * - `script-src 'self'`: the theme bootstrap is an external module-free file.
 * - `style-src 'unsafe-inline'`: React sets inline styles and Tailwind emits
 *   utility class style attributes.
 * - `frame-ancestors *`: the product is designed to run inside preview iframes.
 * Dev mode keeps no CSP because Vite injects inline scripts and a HMR socket.
 */
const PRODUCTION_CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "form-action 'self'",
  "manifest-src 'self'",
  "worker-src 'self' blob:",
  'frame-ancestors *',
].join('; ');

export function createApiApp(options: CreateAppOptions = {}): Express {
  const database = options.database ?? defaultDb;
  const pgPool = options.pgPool ?? defaultPool;

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers compatible with iframe previews (no X-Frame-Options)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (process.env.NODE_ENV === 'production') {
      // The production deployment terminates TLS before Express.
      res.setHeader(
        'Strict-Transport-Security',
        'max-age=15552000; includeSubDomains'
      );
      res.setHeader('Content-Security-Policy', PRODUCTION_CSP);
    }
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=()'
    );
    if (req.path.startsWith('/api')) {
      res.setHeader('Cache-Control', 'no-store');
    }
    next();
  });

  if (options.enableRequestLogging !== false) {
    app.use(requestLogger());
  }

  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));

  // Malformed JSON payload guard
  app.use(
    (
      err: unknown,
      _req: Request,
      res: Response,
      next: NextFunction
    ): void => {
      if (
        err instanceof SyntaxError &&
        'status' in err &&
        (err as { status?: number }).status === 400
      ) {
        res.status(400).json({
          error: {
            code: 'INVALID_JSON',
            message: 'Malformed JSON request body.',
          },
        });
        return;
      }
      next(err);
    }
  );

  // Health & Readiness endpoints
  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'KARYASETU',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/ready', async (_req, res) => {
    try {
      await pgPool.query('SELECT 1');
      res.status(200).json({
        status: 'ready',
        service: 'KARYASETU',
        database: 'connected',
      });
    } catch {
      res.status(503).json({
        status: 'not_ready',
        service: 'KARYASETU',
        database: 'unavailable',
      });
    }
  });

  // Apply CSRF & Origin validation to /api mutations
  app.use('/api', csrfProtection);

  // Mount Auth, Department, Employee, Skills Intelligence, Growth, and Workload Pulse routes
  app.use(
    '/api/auth',
    createAuthRouter(database, { rateLimitStore: options.rateLimitStore })
  );
  app.use('/api/users', createUsersRouter(database));
  app.use('/api/departments', createDepartmentsRouter(database));
  app.use('/api/departments', createDepartmentSkillsRouter(database));
  app.use('/api/departments', createDepartmentWorkloadRouter(database));
  app.use('/api/employees', createEmployeesRouter(database));
  app.use('/api/employees', createEmployeeSkillsRouter(database));
  app.use('/api/employees', createEmployeeWorkloadRouter(database));
  app.use('/api/skills', createSkillsCatalogRouter(database));
  app.use('/api/analytics', createAnalyticsRouter(database));
  app.use('/api/goals', createGrowthRouter(database));
  app.use('/api/tasks', createTasksRouter(database));
  app.use('/api/workload', createWorkloadRouter(database));
  app.use('/api/opportunities', createOpportunitiesRouter(database));
  app.use('/api/recognitions', createRecognitionsRouter(database));
  app.use('/api/audit-logs', createAuditLogsRouter(database));

  // Hook for tests or future modular feature routers
  if (options.mountExtraApiRoutes) {
    options.mountExtraApiRoutes(app);
  }

  // Unknown API route handler (404 JSON)
  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'API endpoint not found.',
      },
    });
  });

  // Safe centralized error handler (never leaks stack traces or SQL internals)
  app.use(
    (
      err: unknown,
      _req: Request,
      res: Response,
      _next: NextFunction
    ): void => {
      if (err instanceof ZodError) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Request validation failed.',
            details: formatZodValidationError(err),
          },
        });
        return;
      }

      if (err instanceof AppError) {
        res.status(err.statusCode).json({
          error: {
            code: err.code,
            message: err.message,
            ...(err.details ? { details: err.details } : {}),
          },
        });
        return;
      }

      if (
        typeof err === 'object' &&
        err !== null &&
        'type' in err &&
        (err as { type?: string }).type === 'entity.too.large'
      ) {
        res.status(413).json({
          error: {
            code: 'PAYLOAD_TOO_LARGE',
            message: 'Request payload exceeds the maximum allowed size.',
          },
        });
        return;
      }

      const requestId = (res.locals.requestId as string | undefined) ?? null;
      logEvent('error', 'unhandled_api_error', {
        requestId,
        method: _req.method,
        path: _req.path,
        errorName: err instanceof Error ? err.name : 'UnknownError',
        // Scrubbed: driver messages can echo SQL values.
        errorMessage:
          err instanceof Error ? err.message : 'Unknown error occurred.',
      });
      res.status(500).json({
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'An unexpected error occurred. Please try again later.',
          ...(requestId ? { requestId } : {}),
        },
      });
    }
  );

  return app;
}
