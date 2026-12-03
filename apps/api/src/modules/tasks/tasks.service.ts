import {
  generateInitialRanks,
  needsRebalance,
  rankBetween,
  type CreateTaskInput,
  type MoveTaskInput,
  type TaskCardDTO,
  type TaskDetailDTO,
  type TaskPriority,
  type ToggleAssigneeInput,
  type UpdateTaskInput,
} from '@pmt/shared';
import { prisma } from '../../config/db';
import { emitToProject } from '../../realtime/socket';
import { bumpBoardVersion } from '../../utils/boardCache';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors';
import {
  computeProjectAnalyticsFromDb,
  createAndEmitNotification,
  recordActivity,
  toUserSummary,
} from '../../utils/mappers';
import { sanitizeUserText } from '../../utils/sanitize';
import { generateUuidV7 } from '../../utils/uuid';

async function serializeTaskCard(taskId: string): Promise<TaskCardDTO> {
  const t = await prisma.task.findUniqueOrThrow({
    where: { id: taskId },
    include: {
      assignees: {
        include: {
          user: { select: { id: true, name: true, email: true, avatarUrl: true, jobTitle: true } },
        },
      },
      _count: { select: { comments: true, attachments: true } },
    },
  });

  return {
    id: t.id,
    projectId: t.projectId,
    listId: t.listId,
    title: t.title,
    priority: t.priority as TaskPriority,
    positionRank: t.positionRank,
    version: t.version,
    dueDate: t.dueDate ? t.dueDate.toISOString() : null,
    createdBy: t.createdBy,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
    assignees: t.assignees.map((a) => toUserSummary(a.user)),
    commentsCount: t._count.comments,
    attachmentsCount: t._count.attachments,
  };
}

export async function createTask(params: {
  projectId: string;
  listId: string;
  actorId: string;
  actorName: string;
  input: CreateTaskInput;
}) {
  const { projectId, listId, actorId, actorName, input } = params;

  // Anti-IDOR: Verify list belongs to authorized project
  const list = await prisma.boardList.findFirst({
    where: { id: listId, projectId },
    select: { id: true, title: true },
  });
  if (!list) {
    throw new NotFoundError('Target list not found in this project');
  }

  // Anti-IDOR: Ensure all initial assignees are actual members of this project
  const uniqueAssignees = [...new Set(input.assigneeIds ?? [])];
  if (uniqueAssignees.length > 0) {
    const validMembers = await prisma.projectMember.findMany({
      where: { projectId, userId: { in: uniqueAssignees } },
      select: { userId: true },
    });
    if (validMembers.length !== uniqueAssignees.length) {
      throw new BadRequestError('One or more assignees are not members of this project');
    }
  }

  const lastTask = await prisma.task.findFirst({
    where: { projectId, listId },
    orderBy: { positionRank: 'desc' },
    select: { positionRank: true },
  });

  const taskId = generateUuidV7();
  const cleanTitle = sanitizeUserText(input.title);
  const cleanDescription = sanitizeUserText(input.description ?? '');
  const positionRank = rankBetween(lastTask?.positionRank ?? null, null);

  await prisma.$transaction(async (tx) => {
    await tx.task.create({
      data: {
        id: taskId,
        projectId,
        listId,
        title: cleanTitle,
        description: cleanDescription,
        priority: input.priority,
        positionRank,
        dueDate: input.dueDate ? new Date(input.dueDate) : null,
        createdBy: actorId,
      },
    });

    for (const userId of uniqueAssignees) {
      await tx.taskAssignee.create({
        data: { taskId, userId },
      });
    }

    await tx.activityLog.create({
      data: {
        id: generateUuidV7(),
        projectId,
        taskId,
        actorId,
        actionType: 'task_created',
        metadataJson: JSON.stringify({ title: cleanTitle, listTitle: list.title }),
      },
    });
  });

  await bumpBoardVersion(projectId);
  const card = await serializeTaskCard(taskId);
  emitToProject(projectId, 'task_created', card);

  const analytics = await computeProjectAnalyticsFromDb(projectId);
  emitToProject(projectId, 'analytics_updated', analytics);

  // Notify assignees asynchronously
  for (const userId of uniqueAssignees) {
    if (userId === actorId) continue;
    await createAndEmitNotification({
      userId,
      projectId,
      type: 'task_assigned',
      payload: { taskId, taskTitle: cleanTitle, assignedBy: actorName },
    });
  }

  return card;
}

export async function getTaskDetail(projectId: string, taskId: string): Promise<TaskDetailDTO> {
  const t = await prisma.task.findFirst({
    where: { id: taskId, projectId },
    include: {
      assignees: {
        include: {
          user: { select: { id: true, name: true, email: true, avatarUrl: true, jobTitle: true } },
        },
      },
      attachments: {
        include: {
          uploadedBy: {
            select: { id: true, name: true, email: true, avatarUrl: true, jobTitle: true },
          },
        },
        orderBy: { createdAt: 'desc' },
      },
      _count: { select: { comments: true, attachments: true } },
    },
  });

  if (!t) {
    throw new NotFoundError('Task not found in this project');
  }

  return {
    id: t.id,
    projectId: t.projectId,
    listId: t.listId,
    title: t.title,
    description: t.description,
    priority: t.priority as TaskPriority,
    positionRank: t.positionRank,
    version: t.version,
    dueDate: t.dueDate ? t.dueDate.toISOString() : null,
    createdBy: t.createdBy,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
    assignees: t.assignees.map((a) => toUserSummary(a.user)),
    commentsCount: t._count.comments,
    attachmentsCount: t._count.attachments,
    attachments: t.attachments.map((att) => ({
      id: att.id,
      taskId: att.taskId,
      originalName: att.originalName,
      mimeType: att.mimeType,
      sizeBytes: att.sizeBytes,
      uploadedBy: toUserSummary(att.uploadedBy),
      createdAt: att.createdAt.toISOString(),
    })),
  };
}

export async function updateTask(params: {
  projectId: string;
  taskId: string;
  actorId: string;
  input: UpdateTaskInput;
}) {
  const { projectId, taskId, actorId, input } = params;

  const existing = await prisma.task.findFirst({
    where: { id: taskId, projectId },
  });
  if (!existing) {
    throw new NotFoundError('Task not found in this project');
  }

  // Optimistic Concurrency Control (OCC)
  const updateResult = await prisma.task.updateMany({
    where: { id: taskId, projectId, version: input.version },
    data: {
      ...(input.title !== undefined ? { title: sanitizeUserText(input.title) } : {}),
      ...(input.description !== undefined
        ? { description: sanitizeUserText(input.description) }
        : {}),
      ...(input.priority !== undefined ? { priority: input.priority } : {}),
      ...(input.dueDate !== undefined
        ? { dueDate: input.dueDate ? new Date(input.dueDate) : null }
        : {}),
      version: { increment: 1 },
    },
  });

  if (updateResult.count === 0) {
    throw new ConflictError(
      'This task was modified by another team member. Please refresh to get the latest version.'
    );
  }

  await recordActivity({
    projectId,
    taskId,
    actorId,
    actionType: 'task_updated',
    metadata: { fields: Object.keys(input).filter((k) => k !== 'version') },
  });

  await bumpBoardVersion(projectId);
  const detail = await getTaskDetail(projectId, taskId);
  emitToProject(projectId, 'task_updated', detail);

  if (input.priority !== undefined) {
    const analytics = await computeProjectAnalyticsFromDb(projectId);
    emitToProject(projectId, 'analytics_updated', analytics);
  }

  return detail;
}

/**
 * High-Performance O(1) Task Move with:
 * - Cross-Entity Anti-IDOR check (task + targetList must belong to same projectId)
 * - Optimistic Concurrency Control (version check)
 * - Fractional Indexing (LexoRank) + auto-rebalance if rank string grows long
 * - Atomic Activity Log & Delta WebSocket Broadcast
 */
export async function moveTask(params: {
  projectId: string;
  taskId: string;
  actorId: string;
  input: MoveTaskInput;
  socketId?: string;
}) {
  const { projectId, taskId, actorId, input, socketId } = params;

  const [task, targetList, sourceList] = await Promise.all([
    prisma.task.findFirst({ where: { id: taskId, projectId } }),
    prisma.boardList.findFirst({ where: { id: input.targetListId, projectId } }),
    prisma.task
      .findFirst({ where: { id: taskId, projectId }, select: { list: { select: { title: true } } } })
      .then((r) => r?.list ?? null),
  ]);

  if (!task) {
    throw new NotFoundError('Task not found in this project');
  }
  if (!targetList) {
    // Prevents cross-project IDOR where attacker passes targetListId from another project
    throw new NotFoundError('Target list not found in this project');
  }

  let newRank: string;
  try {
    newRank = rankBetween(input.prevRank ?? null, input.nextRank ?? null);
  } catch (err) {
    throw new BadRequestError(err instanceof Error ? err.message : 'Invalid rank boundaries');
  }

  const fromListId = task.listId;
  const newVersion = task.version + 1;

  await prisma.$transaction(async (tx) => {
    const res = await tx.task.updateMany({
      where: { id: taskId, projectId, version: input.version },
      data: {
        listId: targetList.id,
        positionRank: newRank,
        version: { increment: 1 },
      },
    });

    if (res.count === 0) {
      throw new ConflictError('Task was moved or edited by another user concurrently');
    }

    // Automatic rare rebalance if fractional rank grows past threshold
    if (needsRebalance(newRank)) {
      const listTasks = await tx.task.findMany({
        where: { projectId, listId: targetList.id },
        orderBy: { positionRank: 'asc' },
        select: { id: true },
      });
      const freshRanks = generateInitialRanks(listTasks.length);
      for (let i = 0; i < listTasks.length; i++) {
        const r = freshRanks[i];
        await tx.task.update({
          where: { id: listTasks[i].id },
          data: { positionRank: r },
        });
        if (listTasks[i].id === taskId) {
          newRank = r;
        }
      }
    }

    await tx.activityLog.create({
      data: {
        id: generateUuidV7(),
        projectId,
        taskId,
        actorId,
        actionType: fromListId === targetList.id ? 'task_reordered' : 'task_moved',
        metadataJson: JSON.stringify({
          fromListId,
          fromListTitle: sourceList?.title ?? '',
          toListId: targetList.id,
          toListTitle: targetList.title,
        }),
      },
    });
  });

  const delta = {
    taskId,
    projectId,
    fromListId,
    toListId: targetList.id,
    positionRank: newRank,
    version: newVersion,
    movedBy: actorId,
  };

  await bumpBoardVersion(projectId);
  emitToProject(projectId, 'task_moved', delta, socketId);

  const analytics = await computeProjectAnalyticsFromDb(projectId);
  emitToProject(projectId, 'analytics_updated', analytics);

  return { ...delta, analytics };
}

export async function deleteTask(projectId: string, taskId: string, actorId: string) {
  const existing = await prisma.task.findFirst({
    where: { id: taskId, projectId },
    select: { id: true, title: true, listId: true },
  });
  if (!existing) {
    throw new NotFoundError('Task not found in this project');
  }

  await prisma.task.delete({ where: { id: existing.id } });
  await recordActivity({
    projectId,
    actorId,
    actionType: 'task_deleted',
    metadata: { taskId: existing.id, title: existing.title },
  });

  await bumpBoardVersion(projectId);
  emitToProject(projectId, 'task_deleted', { taskId: existing.id, listId: existing.listId });
  const analytics = await computeProjectAnalyticsFromDb(projectId);
  emitToProject(projectId, 'analytics_updated', analytics);
}

export async function toggleTaskAssignee(params: {
  projectId: string;
  taskId: string;
  actorId: string;
  actorName: string;
  input: ToggleAssigneeInput;
}) {
  const { projectId, taskId, actorId, actorName, input } = params;

  const [task, member] = await Promise.all([
    prisma.task.findFirst({ where: { id: taskId, projectId }, select: { id: true, title: true } }),
    prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId: input.userId } },
      include: {
        user: { select: { id: true, name: true, email: true, avatarUrl: true, jobTitle: true } },
      },
    }),
  ]);

  if (!task) {
    throw new NotFoundError('Task not found in this project');
  }
  if (!member) {
    throw new BadRequestError('Target user is not a member of this project');
  }

  if (input.action === 'assign') {
    await prisma.taskAssignee.upsert({
      where: { taskId_userId: { taskId, userId: input.userId } },
      create: { taskId, userId: input.userId },
      update: {},
    });

    await recordActivity({
      projectId,
      taskId,
      actorId,
      actionType: 'assignee_added',
      metadata: { assigneeId: input.userId, assigneeName: member.user.name },
    });

    if (input.userId !== actorId) {
      await createAndEmitNotification({
        userId: input.userId,
        projectId,
        type: 'task_assigned',
        payload: { taskId, taskTitle: task.title, assignedBy: actorName },
      });
    }
  } else {
    await prisma.taskAssignee.deleteMany({
      where: { taskId, userId: input.userId },
    });

    await recordActivity({
      projectId,
      taskId,
      actorId,
      actionType: 'assignee_removed',
      metadata: { assigneeId: input.userId, assigneeName: member.user.name },
    });
  }

  await bumpBoardVersion(projectId);
  const card = await serializeTaskCard(taskId);
  emitToProject(projectId, 'assignee_updated', { taskId, assignees: card.assignees });
  return card;
}
