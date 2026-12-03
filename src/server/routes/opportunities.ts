import { Router } from 'express';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { db as defaultDb } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import { createAuthMiddleware } from '../middleware/auth.ts';
import {
  convertOpportunityGapToGoal,
  getOpportunityMatches,
} from '../services/opportunityMatcherService.ts';
import {
  createOpportunity,
  getOpportunityById,
  listOpportunities,
  updateOpportunity,
} from '../services/opportunityService.ts';
import { opportunityIdParamSchema } from '../validation/opportunities.ts';

export function createOpportunitiesRouter(
  database: NodePgDatabase<typeof schema> = defaultDb
): Router {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(database);

  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const result = await listOpportunities(
        database,
        req.query,
        req.auth!.user
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  // Registered before /:id so "matches" is never parsed as an integer ID
  router.get('/matches', requireAuth, async (req, res, next) => {
    try {
      const result = await getOpportunityMatches(
        database,
        req.query,
        req.auth!.user
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id', requireAuth, async (req, res, next) => {
    try {
      const { id } = opportunityIdParamSchema.parse(req.params);
      const opportunity = await getOpportunityById(
        database,
        id,
        req.auth!.user
      );
      res.status(200).json({ opportunity });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    '/',
    requireAuth,
    requireRole('admin', 'manager'),
    async (req, res, next) => {
      try {
        const opportunity = await createOpportunity(
          database,
          req.body,
          req.auth!.user
        );
        res.status(201).json({ opportunity });
      } catch (error) {
        next(error);
      }
    }
  );

  router.patch(
    '/:id',
    requireAuth,
    requireRole('admin', 'manager'),
    async (req, res, next) => {
      try {
        const { id } = opportunityIdParamSchema.parse(req.params);
        const opportunity = await updateOpportunity(
          database,
          id,
          req.body,
          req.auth!.user
        );
        res.status(200).json({ opportunity });
      } catch (error) {
        next(error);
      }
    }
  );

  router.post('/:id/growth-goals', requireAuth, async (req, res, next) => {
    try {
      const { id } = opportunityIdParamSchema.parse(req.params);
      const goal = await convertOpportunityGapToGoal(
        database,
        id,
        req.body,
        req.auth!.user
      );
      res.status(201).json({ goal });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
