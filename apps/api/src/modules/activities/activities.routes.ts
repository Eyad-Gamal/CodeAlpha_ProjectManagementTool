import { Router } from 'express';
import { z } from 'zod';
import { uuidSchema } from '@pmt/shared';
import { prisma } from '../../config/db';
import { requireAuth } from '../../middlewares/auth';
import { readRateLimit } from '../../middlewares/rateLimit';
import { requireProjectPermission } from '../../middlewares/rbac';
import { validate } from '../../middlewares/validate';
import { safeJsonParse, toUserSummary } from '../../utils/mappers';

const paramsSchema = z.object({ projectId: uuidSchema }).strict();
const querySchema = z
  .object({
    taskId: uuidSchema.optional(),
    cursor: uuidSchema.optional(),
    limit: z.coerce.number().int().min(1).max(50).optional().default(25),
  })
  .strict();

export const activitiesRouter = Router({ mergeParams: true });
activitiesRouter.use(requireAuth);

activitiesRouter.get(
  '/',
  readRateLimit,
  validate({ params: paramsSchema, query: querySchema }),
  requireProjectPermission('project:read'),
  async (req, res, next) => {
    try {
      const projectId = String(req.params.projectId);
      const { taskId, cursor, limit } = req.query as unknown as {
        taskId?: string;
        cursor?: string;
        limit: number;
      };

      const rows = await prisma.activityLog.findMany({
        where: {
          projectId,
          ...(taskId ? { taskId } : {}),
        },
        include: {
          actor: { select: { id: true, name: true, email: true, avatarUrl: true, jobTitle: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });

      const hasMore = rows.length > limit;
      const items = hasMore ? rows.slice(0, limit) : rows;
      const nextCursor = hasMore ? items[items.length - 1].id : null;

      res.json({
        data: items.map((a) => ({
          id: a.id,
          projectId: a.projectId,
          taskId: a.taskId,
          actionType: a.actionType,
          metadata: safeJsonParse(a.metadataJson),
          createdAt: a.createdAt.toISOString(),
          actor: toUserSummary(a.actor),
        })),
        meta: { requestId: req.requestId, nextCursor },
      });
    } catch (err) {
      next(err);
    }
  }
);
