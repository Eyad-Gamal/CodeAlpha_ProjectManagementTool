import { Router } from 'express';
import { z } from 'zod';
import { createProjectSchema, updateProjectSchema, uuidSchema } from '@pmt/shared';
import { prisma } from '../../config/db';
import { requireAuth } from '../../middlewares/auth';
import { idempotencyMiddleware } from '../../middlewares/idempotency';
import { readRateLimit, writeRateLimit } from '../../middlewares/rateLimit';
import { requireProjectPermission } from '../../middlewares/rbac';
import { validate } from '../../middlewares/validate';
import {
  createProject,
  deleteProject,
  getProjectBoard,
  getPublicBoardBySlug,
  listUserProjects,
  updateProject,
} from './projects.service';
import { getOrBuildCachedBoard } from '../../utils/boardCache';

const projectIdParams = z.object({ projectId: uuidSchema }).strict();
const slugParams = z.object({ slug: z.string().regex(/^[a-z0-9-]+$/).max(80) }).strict();

export const publicProjectsRouter = Router();

publicProjectsRouter.get('/sitemap-slugs', readRateLimit, async (req, res, next) => {
  try {
    const projects = await prisma.project.findMany({
      where: { visibility: 'public_readonly', status: 'active' },
      select: { slug: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
      take: 500,
    });
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    res.json({
      data: projects.map((p) => ({ slug: p.slug, updatedAt: p.updatedAt.toISOString() })),
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

publicProjectsRouter.get(
  '/:slug',
  readRateLimit,
  validate({ params: slugParams }),
  async (req, res, next) => {
    try {
      const data = await getPublicBoardBySlug(String(req.params.slug));
      res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
      res.json({ data, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

export const projectsRouter = Router();

projectsRouter.use(requireAuth);

projectsRouter.get('/', readRateLimit, async (req, res, next) => {
  try {
    const projects = await listUserProjects(req.authUser!.id);
    res.json({ data: projects, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

projectsRouter.post(
  '/',
  writeRateLimit,
  idempotencyMiddleware(),
  validate({ body: createProjectSchema }),
  async (req, res, next) => {
    try {
      const created = await createProject(req.authUser!.id, req.body);
      res.status(201).json({ data: created, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

projectsRouter.get(
  '/:projectId/board',
  readRateLimit,
  validate({ params: projectIdParams }),
  requireProjectPermission('project:read'),
  async (req, res, next) => {
    try {
      const projectId = String(req.params.projectId);
      const cached = await getOrBuildCachedBoard(projectId, req.projectRole!, async () => {
        const { board } = await getProjectBoard(projectId, req.projectRole!);
        return { data: board };
      });

      res.setHeader('ETag', cached.etag);
      res.setHeader('Cache-Control', 'private, no-cache');
      res.setHeader('Vary', 'Accept-Encoding');

      if (req.header('if-none-match') === cached.etag) {
        return res.status(304).end();
      }

      const acceptEncoding = req.header('accept-encoding') ?? '';
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (acceptEncoding.includes('gzip')) {
        res.setHeader('Content-Encoding', 'gzip');
        return res.status(200).send(cached.gzipBuffer);
      }
      return res.status(200).send(cached.jsonBuffer);
    } catch (err) {
      next(err);
    }
  }
);

projectsRouter.patch(
  '/:projectId',
  writeRateLimit,
  validate({ params: projectIdParams, body: updateProjectSchema }),
  requireProjectPermission('project:update'),
  async (req, res, next) => {
    try {
      const updated = await updateProject(String(req.params.projectId), req.authUser!.id, req.body);
      res.json({ data: updated, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

projectsRouter.delete(
  '/:projectId',
  writeRateLimit,
  validate({ params: projectIdParams }),
  requireProjectPermission('project:delete'),
  async (req, res, next) => {
    try {
      await deleteProject(String(req.params.projectId));
      res.status(200).json({ data: { deleted: true }, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);
