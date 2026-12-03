import { Router } from 'express';
import { z } from 'zod';
import {
  createTaskSchema,
  moveTaskSchema,
  toggleAssigneeSchema,
  updateTaskSchema,
  uuidSchema,
} from '@pmt/shared';
import { requireAuth } from '../../middlewares/auth';
import { idempotencyMiddleware } from '../../middlewares/idempotency';
import { readRateLimit, writeRateLimit } from '../../middlewares/rateLimit';
import { requireProjectPermission } from '../../middlewares/rbac';
import { validate } from '../../middlewares/validate';
import {
  createTask,
  deleteTask,
  getTaskDetail,
  moveTask,
  toggleTaskAssignee,
  updateTask,
} from './tasks.service';

const projectListParams = z.object({ projectId: uuidSchema, listId: uuidSchema }).strict();
const projectTaskParams = z.object({ projectId: uuidSchema, taskId: uuidSchema }).strict();

export const projectTasksRouter = Router({ mergeParams: true });
projectTasksRouter.use(requireAuth);

projectTasksRouter.post(
  '/lists/:listId/tasks',
  writeRateLimit,
  idempotencyMiddleware(),
  validate({ params: projectListParams, body: createTaskSchema }),
  requireProjectPermission('task:create'),
  async (req, res, next) => {
    try {
      const card = await createTask({
        projectId: String(req.params.projectId),
        listId: String(req.params.listId),
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
        input: req.body,
      });
      res.status(201).json({ data: card, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

projectTasksRouter.get(
  '/tasks/:taskId',
  readRateLimit,
  validate({ params: projectTaskParams }),
  requireProjectPermission('project:read'),
  async (req, res, next) => {
    try {
      const detail = await getTaskDetail(String(req.params.projectId), String(req.params.taskId));
      res.json({ data: detail, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

projectTasksRouter.patch(
  '/tasks/:taskId',
  writeRateLimit,
  validate({ params: projectTaskParams, body: updateTaskSchema }),
  requireProjectPermission('task:update'),
  async (req, res, next) => {
    try {
      const updated = await updateTask({
        projectId: String(req.params.projectId),
        taskId: String(req.params.taskId),
        actorId: req.authUser!.id,
        input: req.body,
      });
      res.json({ data: updated, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

projectTasksRouter.patch(
  '/tasks/:taskId/move',
  writeRateLimit,
  validate({ params: projectTaskParams, body: moveTaskSchema }),
  requireProjectPermission('task:move'),
  async (req, res, next) => {
    try {
      const socketId = req.header('x-socket-id') ?? undefined;
      const result = await moveTask({
        projectId: String(req.params.projectId),
        taskId: String(req.params.taskId),
        actorId: req.authUser!.id,
        input: req.body,
        socketId,
      });
      res.json({ data: result, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

projectTasksRouter.delete(
  '/tasks/:taskId',
  writeRateLimit,
  validate({ params: projectTaskParams }),
  requireProjectPermission('task:delete'),
  async (req, res, next) => {
    try {
      await deleteTask(String(req.params.projectId), String(req.params.taskId), req.authUser!.id);
      res.json({
        data: { deleted: true, taskId: String(req.params.taskId) },
        meta: { requestId: req.requestId },
      });
    } catch (err) {
      next(err);
    }
  }
);

projectTasksRouter.post(
  '/tasks/:taskId/assignees',
  writeRateLimit,
  validate({ params: projectTaskParams, body: toggleAssigneeSchema }),
  requireProjectPermission('task:assign'),
  async (req, res, next) => {
    try {
      const card = await toggleTaskAssignee({
        projectId: String(req.params.projectId),
        taskId: String(req.params.taskId),
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
        input: req.body,
      });
      res.json({ data: card, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);
