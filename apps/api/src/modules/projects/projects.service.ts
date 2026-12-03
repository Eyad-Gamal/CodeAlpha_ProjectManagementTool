import {
  generateInitialRanks,
  type BoardResponseDTO,
  type CreateProjectInput,
  type ProjectRole,
  type ProjectStatus,
  type ProjectSummaryDTO,
  type ProjectVisibility,
  type TaskPriority,
  type UpdateProjectInput,
} from '@pmt/shared';
import { prisma } from '../../config/db';
import { computeWeakETag } from '../../utils/crypto';
import { NotFoundError } from '../../utils/errors';
import { computeAnalytics, recordActivity, toUserSummary } from '../../utils/mappers';
import { generateProjectSlug, sanitizeUserText } from '../../utils/sanitize';
import { generateUuidV7 } from '../../utils/uuid';
import { invalidateMembershipCache } from '../../middlewares/rbac';
import { emitToProject } from '../../realtime/socket';
import { bumpBoardVersion } from '../../utils/boardCache';

export async function listUserProjects(userId: string): Promise<ProjectSummaryDTO[]> {
  const memberships = await prisma.projectMember.findMany({
    where: { userId },
    include: {
      project: {
        include: {
          _count: { select: { members: true } },
          lists: { select: { id: true, isDoneColumn: true } },
          tasks: { select: { listId: true, priority: true } },
        },
      },
    },
    orderBy: { project: { createdAt: 'desc' } },
  });

  return memberships.map((m) => ({
    id: m.project.id,
    slug: m.project.slug,
    name: m.project.name,
    description: m.project.description,
    themeColor: m.project.themeColor,
    visibility: m.project.visibility as ProjectVisibility,
    status: m.project.status as ProjectStatus,
    myRole: m.role as ProjectRole,
    memberCount: m.project._count.members,
    analytics: computeAnalytics(m.project.lists, m.project.tasks),
    createdAt: m.project.createdAt.toISOString(),
  }));
}

export async function createProject(ownerId: string, input: CreateProjectInput) {
  const projectId = generateUuidV7();
  const cleanName = sanitizeUserText(input.name);
  const cleanDesc = sanitizeUserText(input.description ?? '');
  const slug = generateProjectSlug(cleanName);
  const initialRanks = generateInitialRanks(4);

  const project = await prisma.$transaction(async (tx) => {
    const created = await tx.project.create({
      data: {
        id: projectId,
        ownerId,
        slug,
        name: cleanName,
        description: cleanDesc,
        themeColor: input.themeColor,
        visibility: input.visibility,
      },
    });

    await tx.projectMember.create({
      data: {
        id: generateUuidV7(),
        projectId,
        userId: ownerId,
        role: 'owner',
      },
    });

    const defaultLists = [
      { title: 'To Do', rank: initialRanks[0], isDoneColumn: false },
      { title: 'In Progress', rank: initialRanks[1], isDoneColumn: false },
      { title: 'In Review', rank: initialRanks[2], isDoneColumn: false },
      { title: 'Done', rank: initialRanks[3], isDoneColumn: true },
    ];

    for (const col of defaultLists) {
      await tx.boardList.create({
        data: {
          id: generateUuidV7(),
          projectId,
          title: col.title,
          positionRank: col.rank,
          isDoneColumn: col.isDoneColumn,
        },
      });
    }

    await tx.activityLog.create({
      data: {
        id: generateUuidV7(),
        projectId,
        actorId: ownerId,
        actionType: 'project_created',
        metadataJson: JSON.stringify({ name: cleanName }),
      },
    });

    return created;
  });

  await invalidateMembershipCache(projectId, ownerId);
  return project;
}

/**
 * Fetches full Kanban board with ZERO N+1 queries and SLIM task card projection
 * (excludes bulky descriptions & comments; loads them lazily on Task Detail Modal open).
 */
export async function getProjectBoard(
  projectId: string,
  myRole: ProjectRole
): Promise<{ board: BoardResponseDTO; etag: string }> {
  const [project, members, lists, tasks] = await Promise.all([
    prisma.project.findUnique({ where: { id: projectId } }),
    prisma.projectMember.findMany({
      where: { projectId },
      include: {
        user: {
          select: { id: true, name: true, email: true, avatarUrl: true, jobTitle: true },
        },
      },
      orderBy: { joinedAt: 'asc' },
    }),
    prisma.boardList.findMany({
      where: { projectId },
      orderBy: { positionRank: 'asc' },
    }),
    prisma.task.findMany({
      where: { projectId },
      select: {
        id: true,
        projectId: true,
        listId: true,
        title: true,
        priority: true,
        positionRank: true,
        version: true,
        dueDate: true,
        createdBy: true,
        createdAt: true,
        updatedAt: true,
        assignees: {
          include: {
            user: {
              select: { id: true, name: true, email: true, avatarUrl: true, jobTitle: true },
            },
          },
        },
        _count: {
          select: { comments: true, attachments: true },
        },
      },
      orderBy: { positionRank: 'asc' },
    }),
  ]);

  if (!project) {
    throw new NotFoundError('Project not found');
  }

  const tasksByList = new Map<string, BoardResponseDTO['lists'][number]['tasks']>();
  for (const list of lists) {
    tasksByList.set(list.id, []);
  }

  let latestTimestamp = project.updatedAt.getTime();
  for (const list of lists) {
    latestTimestamp = Math.max(latestTimestamp, list.updatedAt.getTime());
  }

  for (const t of tasks) {
    latestTimestamp = Math.max(latestTimestamp, t.updatedAt.getTime());
    const bucket = tasksByList.get(t.listId);
    if (!bucket) continue;
    bucket.push({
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
    });
  }

  const analytics = computeAnalytics(lists, tasks);

  const board: BoardResponseDTO = {
    project: {
      id: project.id,
      slug: project.slug,
      name: project.name,
      description: project.description,
      themeColor: project.themeColor,
      visibility: project.visibility as ProjectVisibility,
      status: project.status as ProjectStatus,
      ownerId: project.ownerId,
      myRole,
      createdAt: project.createdAt.toISOString(),
    },
    members: members.map((m) => ({
      id: m.id,
      userId: m.userId,
      role: m.role as ProjectRole,
      joinedAt: m.joinedAt.toISOString(),
      user: toUserSummary(m.user),
    })),
    lists: lists.map((l) => ({
      id: l.id,
      projectId: l.projectId,
      title: l.title,
      positionRank: l.positionRank,
      isDoneColumn: l.isDoneColumn,
      tasks: tasksByList.get(l.id) ?? [],
    })),
    analytics,
  };

  const etagFingerprint = `${project.id}:${myRole}:${latestTimestamp}:${lists.length}:${tasks.length}:${members.length}:${analytics.doneTasks}`;
  return { board, etag: computeWeakETag(etagFingerprint) };
}

/**
 * Public SEO Read-Only Board endpoint — strips private emails and only serves public_readonly projects.
 */
export async function getPublicBoardBySlug(slug: string) {
  const project = await prisma.project.findFirst({
    where: {
      slug,
      visibility: 'public_readonly',
      status: 'active',
    },
    include: {
      lists: { orderBy: { positionRank: 'asc' } },
      tasks: {
        orderBy: { positionRank: 'asc' },
        select: {
          id: true,
          listId: true,
          title: true,
          priority: true,
          positionRank: true,
          dueDate: true,
          _count: { select: { comments: true, attachments: true } },
        },
      },
    },
  });

  if (!project) {
    throw new NotFoundError('Public board not found');
  }

  const analytics = computeAnalytics(project.lists, project.tasks);
  return {
    project: {
      id: project.id,
      slug: project.slug,
      name: project.name,
      description: project.description,
      themeColor: project.themeColor,
      updatedAt: project.updatedAt.toISOString(),
    },
    analytics,
    lists: project.lists.map((l) => ({
      id: l.id,
      title: l.title,
      isDoneColumn: l.isDoneColumn,
      tasks: project.tasks
        .filter((t) => t.listId === l.id)
        .map((t) => ({
          id: t.id,
          title: t.title,
          priority: t.priority,
          dueDate: t.dueDate ? t.dueDate.toISOString() : null,
          commentsCount: t._count.comments,
          attachmentsCount: t._count.attachments,
        })),
    })),
  };
}

export async function updateProject(projectId: string, actorId: string, input: UpdateProjectInput) {
  const updated = await prisma.project.update({
    where: { id: projectId },
    data: {
      ...(input.name !== undefined ? { name: sanitizeUserText(input.name) } : {}),
      ...(input.description !== undefined ? { description: sanitizeUserText(input.description) } : {}),
      ...(input.themeColor !== undefined ? { themeColor: input.themeColor } : {}),
      ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    },
  });

  await recordActivity({
    projectId,
    actorId,
    actionType: 'project_updated',
    metadata: { fields: Object.keys(input) },
  });

  await bumpBoardVersion(projectId);
  emitToProject(projectId, 'project_updated', {
    id: updated.id,
    name: updated.name,
    description: updated.description,
    themeColor: updated.themeColor,
    visibility: updated.visibility,
    status: updated.status,
  });

  return updated;
}

export async function deleteProject(projectId: string) {
  await prisma.project.delete({ where: { id: projectId } });
  await invalidateMembershipCache(projectId);
  await bumpBoardVersion(projectId);
  emitToProject(projectId, 'project_deleted', { projectId });
}
