import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { initCache, getCache } from '../src/config/cache';
import { prisma } from '../src/config/db';

process.env.NODE_ENV = 'test';

const app = createApp();

function extractCookie(setCookies: string[] | string | undefined, name: string): string {
  const list = Array.isArray(setCookies) ? setCookies : setCookies ? [setCookies] : [];
  const match = list.find((c) => c.startsWith(`${name}=`));
  return match ?? '';
}

describe('KanbanFlow API — Security, Performance & Functional Verification Suite', () => {
  beforeAll(async () => {
    await initCache();
    // Clean test DB state
    await prisma.notification.deleteMany();
    await prisma.activityLog.deleteMany();
    await prisma.taskAttachment.deleteMany();
    await prisma.taskComment.deleteMany();
    await prisma.taskAssignee.deleteMany();
    await prisma.task.deleteMany();
    await prisma.boardList.deleteMany();
    await prisma.projectMember.deleteMany();
    await prisma.project.deleteMany();
    await prisma.refreshToken.deleteMany();
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    await getCache().close();
    await prisma.$disconnect();
  });

  it('exposes hardened security headers and SEO noindex on API routes', async () => {
    const res = await request(app).get('/api/v1/public/projects/sitemap-slugs');
    expect(res.status).toBe(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['x-robots-tag']).toContain('noindex');
    expect(res.headers['x-request-id']).toMatch(/^req_/);
  });

  it('rejects weak passwords and blocks Mass Assignment via strict Zod schemas', async () => {
    const weak = await request(app).post('/api/v1/auth/register').send({
      name: 'Test User',
      email: 'weak@test.dev',
      password: '123',
    });
    expect(weak.status).toBe(400);
    expect(weak.headers['content-type']).toContain('application/problem+json');

    const massAssign = await request(app).post('/api/v1/auth/register').send({
      name: 'Attacker',
      email: 'attacker@test.dev',
      password: 'StrongPassword@2026!',
      isActive: false,
      role: 'owner',
    });
    expect(massAssign.status).toBe(400);
  });

  it('enforces Argon2id auth, Refresh Token Rotation, and Reuse Detection', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Alice Owner',
      email: 'alice.sec@test.dev',
      password: 'StrongPassword@2026!',
    });
    expect(reg.status).toBe(201);
    expect(reg.body.data.accessToken).toBeTruthy();

    const cookie1 = extractCookie(reg.headers['set-cookie'], 'kf_refresh_token');
    expect(cookie1).toContain('HttpOnly');
    expect(cookie1).toContain('SameSite=Strict');

    // First valid refresh -> rotates token
    const refresh1 = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie1.split(';')[0]);
    expect(refresh1.status).toBe(200);
    const cookie2 = extractCookie(refresh1.headers['set-cookie'], 'kf_refresh_token');
    expect(cookie2).toBeTruthy();

    // SECURITY: Replaying revoked cookie1 triggers Reuse Detection & revokes cookie2!
    const replay = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie1.split(';')[0]);
    expect(replay.status).toBe(401);

    // Even cookie2 (same family) must now be revoked!
    const afterRevoke = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie2.split(';')[0]);
    expect(afterRevoke.status).toBe(401);
  });

  it('locks account after repeated failed login attempts', async () => {
    await request(app).post('/api/v1/auth/register').send({
      name: 'Lock Target',
      email: 'lock@test.dev',
      password: 'StrongPassword@2026!',
    });

    for (let i = 0; i < 5; i++) {
      const fail = await request(app).post('/api/v1/auth/login').send({
        email: 'lock@test.dev',
        password: 'WrongPassword@2026!',
      });
      expect(fail.status).toBe(401);
    }

    // 6th attempt even with right password must be locked (429)
    const locked = await request(app).post('/api/v1/auth/login').send({
      email: 'lock@test.dev',
      password: 'StrongPassword@2026!',
    });
    expect(locked.status).toBe(429);
  });

  it('enforces RBAC, Anti-IDOR across projects, ETag 304, OCC 409, Idempotency, XSS & Magic-Bytes uploads', async () => {
    // Create 3 users: Owner A, Viewer B, Outsider C
    const [uA, uB, uC] = await Promise.all([
      request(app).post('/api/v1/auth/register').send({
        name: 'Owner A',
        email: 'ownera@test.dev',
        password: 'StrongPassword@2026!',
      }),
      request(app).post('/api/v1/auth/register').send({
        name: 'Viewer B',
        email: 'viewerb@test.dev',
        password: 'StrongPassword@2026!',
      }),
      request(app).post('/api/v1/auth/register').send({
        name: 'Outsider C',
        email: 'outsiderc@test.dev',
        password: 'StrongPassword@2026!',
      }),
    ]);

    const tokenA = uA.body.data.accessToken as string;
    const tokenB = uB.body.data.accessToken as string;
    const tokenC = uC.body.data.accessToken as string;

    // Owner A creates Project A; Outsider C creates Project C
    const projA = await request(app)
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Alpha Project', themeColor: '#6366f1' });
    expect(projA.status).toBe(201);
    const projectAId = projA.body.data.id as string;

    const projC = await request(app)
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${tokenC}`)
      .send({ name: 'Charlie Private Project' });
    const projectCId = projC.body.data.id as string;

    // Invite Viewer B to Project A as read-only viewer
    const inviteRes = await request(app)
      .post(`/api/v1/projects/${projectAId}/members`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ email: 'viewerb@test.dev', role: 'viewer' });
    expect(inviteRes.status).toBe(201);

    // Outsider C cannot read Project A (Anti-IDOR)
    const outsiderBoard = await request(app)
      .get(`/api/v1/projects/${projectAId}/board`)
      .set('Authorization', `Bearer ${tokenC}`);
    expect(outsiderBoard.status).toBe(403);

    // Fetch Board A + test ETag 304 caching
    const boardA1 = await request(app)
      .get(`/api/v1/projects/${projectAId}/board`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(boardA1.status).toBe(200);
    const etag = boardA1.headers.etag;
    expect(etag).toBeTruthy();

    const boardA304 = await request(app)
      .get(`/api/v1/projects/${projectAId}/board`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('If-None-Match', etag);
    expect(boardA304.status).toBe(304);

    const listTodoA = boardA1.body.data.lists[0].id as string;
    const listDoneA = boardA1.body.data.lists[3].id as string;

    // Fetch Board C's list ID for cross-project IDOR test
    const boardC = await request(app)
      .get(`/api/v1/projects/${projectCId}/board`)
      .set('Authorization', `Bearer ${tokenC}`);
    const foreignListC = boardC.body.data.lists[0].id as string;

    // Viewer B can READ Board A, but CANNOT create tasks (RBAC)
    const viewerRead = await request(app)
      .get(`/api/v1/projects/${projectAId}/board`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(viewerRead.status).toBe(200);

    const viewerWrite = await request(app)
      .post(`/api/v1/projects/${projectAId}/lists/${listTodoA}/tasks`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ title: 'Unauthorized task' });
    expect(viewerWrite.status).toBe(403);

    // Create Task with Idempotency-Key
    const idemKey = 'idem_task_create_001';
    const taskRes1 = await request(app)
      .post(`/api/v1/projects/${projectAId}/lists/${listTodoA}/tasks`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('Idempotency-Key', idemKey)
      .send({ title: 'Build Secure API', priority: 'critical' });
    expect(taskRes1.status).toBe(201);
    const taskId = taskRes1.body.data.id as string;

    // Replay same Idempotency-Key -> returns same task without duplicate creation
    const taskRes2 = await request(app)
      .post(`/api/v1/projects/${projectAId}/lists/${listTodoA}/tasks`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('Idempotency-Key', idemKey)
      .send({ title: 'Build Secure API', priority: 'critical' });
    expect(taskRes2.status).toBe(201);
    expect(taskRes2.headers['x-idempotent-replayed']).toBe('true');
    expect(taskRes2.body.data.id).toBe(taskId);

    // SECURITY: Cross-project IDOR — attempting to move Task A into Project C's list MUST fail!
    const crossMove = await request(app)
      .patch(`/api/v1/projects/${projectAId}/tasks/${taskId}/move`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ targetListId: foreignListC, version: 1 });
    expect(crossMove.status).toBe(404);

    // Valid move to Done column -> updates analytics to 100% and bumps version to 2
    const validMove = await request(app)
      .patch(`/api/v1/projects/${projectAId}/tasks/${taskId}/move`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ targetListId: listDoneA, version: 1 });
    expect(validMove.status).toBe(200);
    expect(validMove.body.data.version).toBe(2);
    expect(validMove.body.data.analytics.completionPercentage).toBe(100);

    // Optimistic Concurrency Control: stale version=1 MUST return 409 Conflict
    const staleMove = await request(app)
      .patch(`/api/v1/projects/${projectAId}/tasks/${taskId}/move`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ targetListId: listTodoA, version: 1 });
    expect(staleMove.status).toBe(409);

    // XSS Sanitization in Comments
    const commentRes = await request(app)
      .post(`/api/v1/projects/${projectAId}/tasks/${taskId}/comments`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ commentBody: '<script>alert("xss")</script>Looks solid!' });
    expect(commentRes.status).toBe(201);
    expect(commentRes.body.data.commentBody).toBe('Looks solid!');

    // Magic-Bytes File Upload Defense: Reject SVG/HTML disguised as PNG
    const fakePng = Buffer.from('<svg onload="alert(1)"></svg>', 'utf8');
    const badUpload = await request(app)
      .post(`/api/v1/projects/${projectAId}/tasks/${taskId}/attachments`)
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('file', fakePng, 'evil.png');
    expect(badUpload.status).toBe(400);

    // Valid PNG magic bytes -> allowed & downloads with attachment headers
    const realPngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const goodUpload = await request(app)
      .post(`/api/v1/projects/${projectAId}/tasks/${taskId}/attachments`)
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('file', realPngHeader, 'diagram.png');
    expect(goodUpload.status).toBe(201);
    const attachmentId = goodUpload.body.data.id as string;

    const download = await request(app)
      .get(`/api/v1/projects/${projectAId}/attachments/${attachmentId}`)
      .set('Authorization', `Bearer ${tokenB}`); // Viewer can download
    expect(download.status).toBe(200);
    expect(download.headers['content-disposition']).toContain('attachment');
    expect(download.headers['x-content-type-options']).toBe('nosniff');
  });
});
