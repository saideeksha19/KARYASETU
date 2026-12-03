import { Router } from 'express';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { db as defaultDb } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import { createAuthMiddleware } from '../middleware/auth.ts';
import {
  getDepartmentSkillsAnalysis,
  getEmployeeSkillGaps,
} from '../services/skillsAnalyticsService.ts';
import {
  assignEmployeeSkill,
  createDepartmentSkillTarget,
  createSkill,
  getSkillById,
  listDepartmentSkillTargets,
  listEmployeeSkills,
  listSkills,
  removeEmployeeSkill,
  updateDepartmentSkillTarget,
  updateEmployeeSkill,
  updateSkill,
} from '../services/skillsService.ts';
import { idParamSchema } from '../validation/employees.ts';
import {
  deptSkillParamsSchema,
  employeeSkillParamsSchema,
  skillIdParamSchema,
} from '../validation/skills.ts';

export function createSkillsCatalogRouter(
  database: NodePgDatabase<typeof schema> = defaultDb
): Router {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(database);

  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const result = await listSkills(database, req.query);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id', requireAuth, async (req, res, next) => {
    try {
      const { id } = skillIdParamSchema.parse(req.params);
      const result = await getSkillById(database, id, req.auth!.user);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/', requireAuth, requireRole('admin'), async (req, res, next) => {
    try {
      const skill = await createSkill(database, req.body, req.auth!.user);
      res.status(201).json({ skill });
    } catch (error) {
      next(error);
    }
  });

  router.patch(
    '/:id',
    requireAuth,
    requireRole('admin'),
    async (req, res, next) => {
      try {
        const { id } = skillIdParamSchema.parse(req.params);
        const skill = await updateSkill(database, id, req.body, req.auth!.user);
        res.status(200).json({ skill });
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}

export function createEmployeeSkillsRouter(
  database: NodePgDatabase<typeof schema> = defaultDb
): Router {
  const router = Router();
  const { requireAuth } = createAuthMiddleware(database);

  router.get('/:id/skills/gaps', requireAuth, async (req, res, next) => {
    try {
      const { id } = idParamSchema.parse(req.params);
      const result = await getEmployeeSkillGaps(database, id, req.auth!.user);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id/skills', requireAuth, async (req, res, next) => {
    try {
      const { id } = idParamSchema.parse(req.params);
      const items = await listEmployeeSkills(database, id, req.auth!.user);
      res.status(200).json({ items });
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/skills', requireAuth, async (req, res, next) => {
    try {
      const { id } = idParamSchema.parse(req.params);
      const employeeSkill = await assignEmployeeSkill(
        database,
        id,
        req.body,
        req.auth!.user
      );
      res.status(201).json({ employeeSkill });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/:id/skills/:skillId', requireAuth, async (req, res, next) => {
    try {
      const { id, skillId } = employeeSkillParamsSchema.parse(req.params);
      const employeeSkill = await updateEmployeeSkill(
        database,
        id,
        skillId,
        req.body,
        req.auth!.user
      );
      res.status(200).json({ employeeSkill });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/:id/skills/:skillId', requireAuth, async (req, res, next) => {
    try {
      const { id, skillId } = employeeSkillParamsSchema.parse(req.params);
      const result = await removeEmployeeSkill(
        database,
        id,
        skillId,
        req.auth!.user
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}

export function createDepartmentSkillsRouter(
  database: NodePgDatabase<typeof schema> = defaultDb
): Router {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(database);

  router.get('/:id/skill-targets', requireAuth, async (req, res, next) => {
    try {
      const { id } = idParamSchema.parse(req.params);
      const result = await listDepartmentSkillTargets(
        database,
        id,
        req.auth!.user
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post(
    '/:id/skill-targets',
    requireAuth,
    requireRole('admin'),
    async (req, res, next) => {
      try {
        const { id } = idParamSchema.parse(req.params);
        const target = await createDepartmentSkillTarget(
          database,
          id,
          req.body,
          req.auth!.user
        );
        res.status(201).json({ target });
      } catch (error) {
        next(error);
      }
    }
  );

  router.patch(
    '/:id/skill-targets/:skillId',
    requireAuth,
    requireRole('admin'),
    async (req, res, next) => {
      try {
        const { id, skillId } = deptSkillParamsSchema.parse(req.params);
        const target = await updateDepartmentSkillTarget(
          database,
          id,
          skillId,
          req.body,
          req.auth!.user
        );
        res.status(200).json({ target });
      } catch (error) {
        next(error);
      }
    }
  );

  router.get(
    '/:id/skills/analysis',
    requireAuth,
    requireRole('admin', 'manager'),
    async (req, res, next) => {
      try {
        const { id } = idParamSchema.parse(req.params);
        const result = await getDepartmentSkillsAnalysis(
          database,
          id,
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
