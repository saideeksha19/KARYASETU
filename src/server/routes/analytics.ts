import { Router } from 'express';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { db as defaultDb } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import { createAuthMiddleware } from '../middleware/auth.ts';
import { getOverviewAnalytics } from '../services/overviewAnalyticsService.ts';
import { getSkillsAnalyticsOverview } from '../services/skillsAnalyticsService.ts';
import { getWorkloadAnalyticsOverview } from '../services/workloadAnalyticsService.ts';

export function createAnalyticsRouter(
  database: NodePgDatabase<typeof schema> = defaultDb
): Router {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(database);

  router.get('/overview', requireAuth, async (req, res, next) => {
    try {
      const overview = await getOverviewAnalytics(
        database,
        req.query,
        req.auth!.user
      );
      res.status(200).json(overview);
    } catch (error) {
      next(error);
    }
  });

  router.get(
    '/skills',
    requireAuth,
    requireRole('admin', 'manager'),
    async (req, res, next) => {
      try {
        const overview = await getSkillsAnalyticsOverview(
          database,
          req.auth!.user
        );
        res.status(200).json(overview);
      } catch (error) {
        next(error);
      }
    }
  );

  router.get(
    '/workload',
    requireAuth,
    requireRole('admin', 'manager'),
    async (req, res, next) => {
      try {
        const overview = await getWorkloadAnalyticsOverview(
          database,
          req.query,
          req.auth!.user
        );
        res.status(200).json(overview);
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}
