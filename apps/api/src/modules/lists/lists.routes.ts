import { Router } from 'express';
import { z } from 'zod';
import {
  createListSchema,
  rankBetween,
  updateListSchema,
  uuidSchema,
} from '@pmt/shared';
import { prisma } from '../../config/db';
import { requireAuth } from '../../middlewares/auth';
import { writeRateLimit } from '../../middlewares/rateLimit';
import { requireProjectPermission } from '../../middlewares/rbac';
import { validate } from '../../middlewares/validate';
import { emitToProject } from '../../realtime/socket';
import { bumpBoardVersion } from '../../utils/boardCache';
import { BadRequestError, NotFoundError } from '../../utils/errors';
import { computeProjectAnalyticsFromDb, recordActivity } from '../../utils/mappers';
import { sanitizeUserText } from '../../utils/sanitize';
import { generateUuidV7 } from '../../utils/uuid';

const projectParams = z.object({ projectId: uuidSchema }).strict();
const listParams = z.object({ projectId: uuidSchema, listId: uuidSchema }).strict();

export const listsRouter = Router({ mergeParams: true });
listsRouter.use(requireAuth);

listsRouter.post(
  '/',
  writeRateLimit,
  validate({ params: projectParams, body: createListSchema }),
  requireProjectPermission('list:create'),
  async (req, res, next) => {
    try {
      const projectId = String(req.params.projectId);
      const { title, isDoneColumn } = req.body as { title: string; isDoneColumn: boolean };

      const lastList = await prisma.boardList.findFirst({
        where: { projectId },
        orderBy: { positionRank: 'desc' },
        select: { positionRank: true },
      });

      const positionRank = rankBetween(lastList?.positionRank ?? null, null);
      const cleanTitle = sanitizeUserText(title);

      const created = await prisma.boardList.create({
        data: {
          id: generateUuidV7(),
          projectId,
          title: cleanTitle,
          positionRank,
          isDoneColumn: Boolean(isDoneColumn),
        },
      });

      await recordActivity({
        projectId,
        actorId: req.authUser!.id,
        actionType: 'list_created',
        metadata: { listId: created.id, title: created.title },
      });

      const dto = {
        id: created.id,
        projectId: created.projectId,
        title: created.title,
        positionRank: created.positionRank,
        isDoneColumn: created.isDoneColumn,
        tasks: [],
      };

      await bumpBoardVersion(projectId);
      emitToProject(projectId, 'list_created', dto);
      res.status(201).json({ data: dto, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

listsRouter.patch(
  '/:listId',
  writeRateLimit,
  validate({ params: listParams, body: updateListSchema }),
  requireProjectPermission('list:update'),
  async (req, res, next) => {
    try {
      const projectId = String(req.params.projectId);
      const listId = String(req.params.listId);
      const body = req.body as {
        title?: string;
        isDoneColumn?: boolean;
        prevRank?: string | null;
        nextRank?: string | null;
      };

      const existing = await prisma.boardList.findFirst({
        where: { id: listId, projectId },
      });
      if (!existing) {
        throw new NotFoundError('Board list not found in this project');
      }

      let nextPositionRank = existing.positionRank;
      if (body.prevRank !== undefined || body.nextRank !== undefined) {
        try {
          nextPositionRank = rankBetween(body.prevRank ?? null, body.nextRank ?? null);
        } catch (err) {
          throw new BadRequestError(err instanceof Error ? err.message : 'Invalid rank bounds');
        }
      }

      const updated = await prisma.boardList.update({
        where: { id: existing.id },
        data: {
          ...(body.title !== undefined ? { title: sanitizeUserText(body.title) } : {}),
          ...(body.isDoneColumn !== undefined ? { isDoneColumn: body.isDoneColumn } : {}),
          positionRank: nextPositionRank,
        },
      });

      const dto = {
        id: updated.id,
        projectId: updated.projectId,
        title: updated.title,
        positionRank: updated.positionRank,
        isDoneColumn: updated.isDoneColumn,
      };

      await bumpBoardVersion(projectId);
      emitToProject(projectId, 'list_updated', dto);
      if (body.isDoneColumn !== undefined) {
        const analytics = await computeProjectAnalyticsFromDb(projectId);
        emitToProject(projectId, 'analytics_updated', analytics);
      }

      res.json({ data: dto, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

listsRouter.delete(
  '/:listId',
  writeRateLimit,
  validate({ params: listParams }),
  requireProjectPermission('list:delete'),
  async (req, res, next) => {
    try {
      const projectId = String(req.params.projectId);
      const listId = String(req.params.listId);
      const existing = await prisma.boardList.findFirst({
        where: { id: listId, projectId },
        select: { id: true, title: true },
      });
      if (!existing) {
        throw new NotFoundError('Board list not found in this project');
      }

      await prisma.boardList.delete({ where: { id: existing.id } });
      await recordActivity({
        projectId,
        actorId: req.authUser!.id,
        actionType: 'list_deleted',
        metadata: { listId: existing.id, title: existing.title },
      });

      await bumpBoardVersion(projectId);
      emitToProject(projectId, 'list_deleted', { listId: existing.id });
      const analytics = await computeProjectAnalyticsFromDb(projectId);
      emitToProject(projectId, 'analytics_updated', analytics);

      res.json({ data: { deleted: true, listId: existing.id }, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);
