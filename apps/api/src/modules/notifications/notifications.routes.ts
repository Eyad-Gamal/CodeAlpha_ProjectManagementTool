import { Router } from 'express';
import { z } from 'zod';
import { cursorPaginationSchema, uuidSchema } from '@pmt/shared';
import { prisma } from '../../config/db';
import { requireAuth } from '../../middlewares/auth';
import { readRateLimit, writeRateLimit } from '../../middlewares/rateLimit';
import { validate } from '../../middlewares/validate';
import { NotFoundError } from '../../utils/errors';
import { safeJsonParse } from '../../utils/mappers';

const notifParams = z.object({ notificationId: uuidSchema }).strict();

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get(
  '/',
  readRateLimit,
  validate({ query: cursorPaginationSchema }),
  async (req, res, next) => {
    try {
      const userId = req.authUser!.id;
      const { cursor, limit } = req.query as unknown as { cursor?: string; limit: number };

      const [rows, unreadCount] = await Promise.all([
        prisma.notification.findMany({
          where: { userId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: limit + 1,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        }),
        prisma.notification.count({
          where: { userId, isRead: false },
        }),
      ]);

      const hasMore = rows.length > limit;
      const items = hasMore ? rows.slice(0, limit) : rows;
      const nextCursor = hasMore ? items[items.length - 1].id : null;

      res.json({
        data: {
          unreadCount,
          items: items.map((n) => ({
            id: n.id,
            projectId: n.projectId,
            type: n.type,
            payload: safeJsonParse(n.payloadJson),
            isRead: n.isRead,
            createdAt: n.createdAt.toISOString(),
          })),
        },
        meta: { requestId: req.requestId, nextCursor },
      });
    } catch (err) {
      next(err);
    }
  }
);

notificationsRouter.patch('/read-all', writeRateLimit, async (req, res, next) => {
  try {
    await prisma.notification.updateMany({
      where: { userId: req.authUser!.id, isRead: false },
      data: { isRead: true },
    });
    res.json({ data: { markedAllRead: true }, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.patch(
  '/:notificationId/read',
  writeRateLimit,
  validate({ params: notifParams }),
  async (req, res, next) => {
    try {
      const updated = await prisma.notification.updateMany({
        where: { id: String(req.params.notificationId), userId: req.authUser!.id },
        data: { isRead: true },
      });
      if (updated.count === 0) {
        throw new NotFoundError('Notification not found');
      }
      res.json({ data: { isRead: true }, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);
