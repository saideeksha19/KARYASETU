import { Router } from 'express';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { db as defaultDb } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import { createAuthMiddleware } from '../middleware/auth.ts';
import {
  createGoal,
  createMilestone,
  deleteMilestone,
  getGoalById,
  listGoals,
  listMilestones,
  updateGoal,
  updateMilestone,
} from '../services/growthService.ts';
import { goalParamsSchema, milestoneParamsSchema } from '../validation/growth.ts';

export function createGrowthRouter(
  database: NodePgDatabase<typeof schema> = defaultDb
): Router {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(database);

  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const result = await listGoals(database, req.query, req.auth!.user);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id', requireAuth, async (req, res, next) => {
    try {
      const { id } = goalParamsSchema.parse(req.params);
      const goal = await getGoalById(database, id, req.auth!.user);
      res.status(200).json({ goal });
    } catch (error) {
      next(error);
    }
  });

  router.post('/', requireAuth, async (req, res, next) => {
    try {
      const goal = await createGoal(database, req.body, req.auth!.user);
      res.status(201).json({ goal });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/:id', requireAuth, async (req, res, next) => {
    try {
      const { id } = goalParamsSchema.parse(req.params);
      const goal = await updateGoal(database, id, req.body, req.auth!.user);
      res.status(200).json({ goal });
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id/milestones', requireAuth, async (req, res, next) => {
    try {
      const { id } = goalParamsSchema.parse(req.params);
      const items = await listMilestones(database, id, req.auth!.user);
      res.status(200).json({ items });
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/milestones', requireAuth, async (req, res, next) => {
    try {
      const { id } = goalParamsSchema.parse(req.params);
      const result = await createMilestone(
        database,
        id,
        req.body,
        req.auth!.user
      );
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.patch(
    '/:id/milestones/:milestoneId',
    requireAuth,
    async (req, res, next) => {
      try {
        const { id, milestoneId } = milestoneParamsSchema.parse(req.params);
        const result = await updateMilestone(
          database,
          id,
          milestoneId,
          req.body,
          req.auth!.user
        );
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    }
  );

  router.delete(
    '/:id/milestones/:milestoneId',
    requireAuth,
    requireRole('admin', 'manager'),
    async (req, res, next) => {
      try {
        const { id, milestoneId } = milestoneParamsSchema.parse(req.params);
        const result = await deleteMilestone(
          database,
          id,
          milestoneId,
          req.auth!.user
        );
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}
