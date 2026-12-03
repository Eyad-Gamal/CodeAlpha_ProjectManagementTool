import type { ProjectAnalyticsDTO, TaskPriority, UserSummaryDTO } from '@pmt/shared';
import { prisma } from '../config/db';
import { generateUuidV7 } from './uuid';
import { emitToUser } from '../realtime/socket';

export function toUserSummary(user: {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  jobTitle: string | null;
}): UserSummaryDTO {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
    jobTitle: user.jobTitle,
  };
}

export function computeAnalytics(
  lists: Array<{ id: string; isDoneColumn: boolean }>,
  tasks: Array<{ listId: string; priority: string }>
): ProjectAnalyticsDTO {
  const doneListIds = new Set(lists.filter((l) => l.isDoneColumn).map((l) => l.id));
  const byPriority: Record<TaskPriority, number> = {
    low: 0,
    medium: 0,
    high: 0,
    critical: 0,
  };

  let doneTasks = 0;
  for (const t of tasks) {
    if (doneListIds.has(t.listId)) doneTasks += 1;
    if (t.priority in byPriority) {
      byPriority[t.priority as TaskPriority] += 1;
    }
  }

  const totalTasks = tasks.length;
  const completionPercentage =
    totalTasks === 0 ? 0 : Math.round((doneTasks / totalTasks) * 100);

  return {
    totalTasks,
    doneTasks,
    completionPercentage,
    byPriority,
  };
}

export async function computeProjectAnalyticsFromDb(projectId: string): Promise<ProjectAnalyticsDTO> {
  const [lists, tasks] = await Promise.all([
    prisma.boardList.findMany({
      where: { projectId },
      select: { id: true, isDoneColumn: true },
    }),
    prisma.task.findMany({
      where: { projectId },
      select: { listId: true, priority: true },
    }),
  ]);
  return computeAnalytics(lists, tasks);
}

export async function recordActivity(params: {
  projectId: string;
  taskId?: string | null;
  actorId: string;
  actionType: string;
  metadata?: Record<string, unknown>;
}) {
  return prisma.activityLog.create({
    data: {
      id: generateUuidV7(),
      projectId: params.projectId,
      taskId: params.taskId ?? null,
      actorId: params.actorId,
      actionType: params.actionType,
      metadataJson: JSON.stringify(params.metadata ?? {}),
    },
  });
}

export async function createAndEmitNotification(params: {
  userId: string;
  projectId: string | null;
  type: string;
  payload: Record<string, unknown>;
}) {
  const created = await prisma.notification.create({
    data: {
      id: generateUuidV7(),
      userId: params.userId,
      projectId: params.projectId,
      type: params.type,
      payloadJson: JSON.stringify(params.payload),
    },
  });

  const dto = {
    id: created.id,
    projectId: created.projectId,
    type: created.type,
    payload: params.payload,
    isRead: created.isRead,
    createdAt: created.createdAt.toISOString(),
  };

  emitToUser(params.userId, 'notification_new', dto);
  return dto;
}

export function safeJsonParse(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
