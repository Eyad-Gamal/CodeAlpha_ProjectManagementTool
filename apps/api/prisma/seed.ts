import { generateInitialRanks } from '@pmt/shared';
import { prisma } from '../src/config/db';
import { hashPassword } from '../src/utils/crypto';
import { generateUuidV7 } from '../src/utils/uuid';

async function seed() {
  console.log('Seeding KanbanFlow demo workspace...');

  const passwordHash = await hashPassword('DemoPass@2026!');

  const owner = await prisma.user.upsert({
    where: { email: 'alice@kanbanflow.dev' },
    update: {},
    create: {
      id: generateUuidV7(),
      name: 'Alice Carter',
      email: 'alice@kanbanflow.dev',
      passwordHash,
      jobTitle: 'Engineering Lead',
    },
  });

  const member = await prisma.user.upsert({
    where: { email: 'bob@kanbanflow.dev' },
    update: {},
    create: {
      id: generateUuidV7(),
      name: 'Bob Hassan',
      email: 'bob@kanbanflow.dev',
      passwordHash,
      jobTitle: 'Backend Engineer',
    },
  });

  const viewer = await prisma.user.upsert({
    where: { email: 'claire@kanbanflow.dev' },
    update: {},
    create: {
      id: generateUuidV7(),
      name: 'Claire Lin',
      email: 'claire@kanbanflow.dev',
      passwordHash,
      jobTitle: 'Product Stakeholder',
    },
  });

  const existingProject = await prisma.project.findUnique({
    where: { slug: 'kanbanflow-v2-launch' },
  });

  if (existingProject) {
    console.log('Seed project already exists — skipping duplicate creation.');
    return;
  }

  const projectId = generateUuidV7();
  const listRanks = generateInitialRanks(4);
  const taskRanks = generateInitialRanks(6);

  await prisma.$transaction(async (tx) => {
    await tx.project.create({
      data: {
        id: projectId,
        ownerId: owner.id,
        slug: 'kanbanflow-v2-launch',
        name: 'KanbanFlow v2.0 Launch',
        description:
          'Public showcase roadmap demonstrating real-time collaborative Kanban boards, OWASP API security, and Core Web Vitals optimization.',
        themeColor: '#4f46e5',
        visibility: 'public_readonly',
        status: 'active',
      },
    });

    await tx.projectMember.createMany({
      data: [
        { id: generateUuidV7(), projectId, userId: owner.id, role: 'owner' },
        { id: generateUuidV7(), projectId, userId: member.id, role: 'member' },
        { id: generateUuidV7(), projectId, userId: viewer.id, role: 'viewer' },
      ],
    });

    const todoId = generateUuidV7();
    const progressId = generateUuidV7();
    const reviewId = generateUuidV7();
    const doneId = generateUuidV7();

    await tx.boardList.createMany({
      data: [
        { id: todoId, projectId, title: 'To Do', positionRank: listRanks[0], isDoneColumn: false },
        { id: progressId, projectId, title: 'In Progress', positionRank: listRanks[1], isDoneColumn: false },
        { id: reviewId, projectId, title: 'In Review', positionRank: listRanks[2], isDoneColumn: false },
        { id: doneId, projectId, title: 'Done', positionRank: listRanks[3], isDoneColumn: true },
      ],
    });

    const t1 = generateUuidV7();
    const t2 = generateUuidV7();
    const t3 = generateUuidV7();
    const t4 = generateUuidV7();
    const t5 = generateUuidV7();

    await tx.task.createMany({
      data: [
        {
          id: t1,
          projectId,
          listId: todoId,
          title: 'Configure Redis Cluster Failover',
          description: 'Verify Redis adapter reconnect strategy and rate-limiter sliding windows under failover.',
          priority: 'high',
          positionRank: taskRanks[0],
          createdBy: owner.id,
          dueDate: new Date(Date.now() + 4 * 86400000),
        },
        {
          id: t2,
          projectId,
          listId: todoId,
          title: 'Add Automated Lighthouse CI Budget',
          description: 'Enforce SEO = 100 and LCP < 1.5s in GitHub Actions.',
          priority: 'medium',
          positionRank: taskRanks[1],
          createdBy: owner.id,
          dueDate: new Date(Date.now() + 7 * 86400000),
        },
        {
          id: t3,
          projectId,
          listId: progressId,
          title: 'Real-Time Drag-and-Drop Optimistic UI',
          description: 'Move cards in 0ms with fractional LexoRank and automatic conflict recovery.',
          priority: 'critical',
          positionRank: taskRanks[2],
          createdBy: owner.id,
          dueDate: new Date(Date.now() + 2 * 86400000),
        },
        {
          id: t4,
          projectId,
          listId: reviewId,
          title: 'OWASP API Top 10 Security Penetration Suite',
          description: 'Validate Anti-IDOR project scoping, Argon2id hashing, and Refresh Token Reuse Detection.',
          priority: 'critical',
          positionRank: taskRanks[3],
          createdBy: member.id,
        },
        {
          id: t5,
          projectId,
          listId: doneId,
          title: 'Composite Database Indexes & UUIDv7 Schema',
          description: 'Eliminate N+1 queries and ensure O(1) card movement with LexoRank.',
          priority: 'high',
          positionRank: taskRanks[4],
          createdBy: owner.id,
        },
      ],
    });

    await tx.taskAssignee.createMany({
      data: [
        { taskId: t1, userId: member.id },
        { taskId: t3, userId: owner.id },
        { taskId: t3, userId: member.id },
        { taskId: t4, userId: member.id },
        { taskId: t5, userId: owner.id },
      ],
    });

    await tx.taskComment.create({
      data: {
        id: generateUuidV7(),
        taskId: t3,
        userId: member.id,
        commentBody: 'Optimistic rollback on 409 Conflict is wired up and verified with Socket.io rooms.',
      },
    });

    await tx.activityLog.create({
      data: {
        id: generateUuidV7(),
        projectId,
        taskId: t5,
        actorId: owner.id,
        actionType: 'task_moved',
        metadataJson: JSON.stringify({ fromListTitle: 'In Review', toListTitle: 'Done' }),
      },
    });
  });

  console.log('Demo seed complete!');
  console.log('Owner account:  alice@kanbanflow.dev / DemoPass@2026!');
  console.log('Member account: bob@kanbanflow.dev   / DemoPass@2026!');
  console.log('Viewer account: claire@kanbanflow.dev / DemoPass@2026!');
}

seed()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
