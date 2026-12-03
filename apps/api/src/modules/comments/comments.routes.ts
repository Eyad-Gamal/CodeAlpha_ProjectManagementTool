import { Router } from 'express';
import { z } from 'zod';
import { createCommentSchema, cursorPaginationSchema, uuidSchema } from '@pmt/shared';
import { prisma } from '../../config/db';
import { requireAuth } from '../../middlewares/auth';
import { idempotencyMiddleware } from '../../middlewares/idempotency';
import { readRateLimit, writeRateLimit } from '../../middlewares/rateLimit';
import { requireProjectPermission } from '../../middlewares/rbac';
import { validate } from '../../middlewares/validate';
import { emitToProject } from '../../realtime/socket';
import { bumpBoardVersion } from '../../utils/boardCache';
import { NotFoundError } from '../../utils/errors';
import { createAndEmitNotification, recordActivity, toUserSummary } from '../../utils/mappers';
import { sanitizeUserText } from '../../utils/sanitize';
import { generateUuidV7 } from '../../utils/uuid';

const paramsSchema = z.object({ projectId: uuidSchema, taskId: uuidSchema }).strict();

export const commentsRouter = Router({ mergeParams: true });
commentsRouter.use(requireAuth);

commentsRouter.get(
  '/',
  readRateLimit,
  validate({ params: paramsSchema, query: cursorPaginationSchema }),
  requireProjectPermission('project:read'),
  async (req, res, next) => {
    try {
      const projectId = String(req.params.projectId);
      const taskId = String(req.params.taskId);
      const { cursor, limit } = req.query as unknown as { cursor?: string; limit: number };

      const task = await prisma.task.findFirst({
        where: { id: taskId, projectId },
        select: { id: true },
      });
      if (!task) {
        throw new NotFoundError('Task not found in this project');
      }

      const rows = await prisma.taskComment.findMany({
        where: { taskId },
        include: {
          user: { select: { id: true, name: true, email: true, avatarUrl: true, jobTitle: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });

      const hasMore = rows.length > limit;
      const items = hasMore ? rows.slice(0, limit) : rows;
      const nextCursor = hasMore ? items[items.length - 1].id : null;

      res.json({
        data: items.map((c) => ({
          id: c.id,
          taskId: c.taskId,
          commentBody: c.commentBody,
          createdAt: c.createdAt.toISOString(),
          updatedAt: c.updatedAt.toISOString(),
          user: toUserSummary(c.user),
        })),
        meta: { requestId: req.requestId, nextCursor },
      });
    } catch (err) {
      next(err);
    }
  }
);

commentsRouter.post(
  '/',
  writeRateLimit,
  idempotencyMiddleware(),
  validate({ params: paramsSchema, body: createCommentSchema }),
  requireProjectPermission('comment:create'),
  async (req, res, next) => {
    try {
      const projectId = String(req.params.projectId);
      const taskId = String(req.params.taskId);
      const cleanBody = sanitizeUserText((req.body as { commentBody: string }).commentBody);

      const task = await prisma.task.findFirst({
        where: { id: taskId, projectId },
        include: { assignees: { select: { userId: true } } },
      });
      if (!task) {
        throw new NotFoundError('Task not found in this project');
      }

      const created = await prisma.taskComment.create({
        data: {
          id: generateUuidV7(),
          taskId,
          userId: req.authUser!.id,
          commentBody: cleanBody,
        },
        include: {
          user: { select: { id: true, name: true, email: true, avatarUrl: true, jobTitle: true } },
        },
      });

      await recordActivity({
        projectId,
        taskId,
        actorId: req.authUser!.id,
        actionType: 'comment_added',
        metadata: { commentId: created.id, preview: cleanBody.slice(0, 80) },
      });

      const dto = {
        id: created.id,
        taskId: created.taskId,
        commentBody: created.commentBody,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
        user: toUserSummary(created.user),
      };

      await bumpBoardVersion(projectId);
      emitToProject(projectId, 'comment_added', dto);

      // Notify assignees & creator (excluding commenter)
      const notifyIds = new Set<string>([
        task.createdBy,
        ...task.assignees.map((a) => a.userId),
      ]);
      notifyIds.delete(req.authUser!.id);

      for (const recipientId of notifyIds) {
        await createAndEmitNotification({
          userId: recipientId,
          projectId,
          type: 'task_comment',
          payload: {
            taskId,
            taskTitle: task.title,
            commentedBy: req.authUser!.name,
            preview: cleanBody.slice(0, 100),
          },
        });
      }

      res.status(201).json({ data: dto, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);
