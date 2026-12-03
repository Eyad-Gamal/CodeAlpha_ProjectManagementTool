import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { io as ioc, type Socket } from 'socket.io-client';
import { createApp } from '../src/app';
import { initCache, getCache } from '../src/config/cache';
import { prisma } from '../src/config/db';
import { initSocketServer } from '../src/realtime/socket';

process.env.NODE_ENV = 'test';

describe('Socket.io Real-Time Sync & WebSocket Security', () => {
  let httpServer: http.Server;
  let baseUrl: string;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    await initCache();
    app = createApp();
    httpServer = http.createServer(app);
    initSocketServer(httpServer);

    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await getCache().close();
    await prisma.$disconnect();
  });

  it('rejects unauthenticated WebSocket handshakes', async () => {
    const err = await new Promise<Error>((resolve) => {
      const socket = ioc(baseUrl, {
        transports: ['websocket'],
        reconnection: false,
      });
      socket.on('connect_error', (e) => {
        socket.disconnect();
        resolve(e);
      });
    });
    expect(err.message).toContain('UNAUTHORIZED');
  });

  it('blocks unauthorized room joins, broadcasts task_moved to members, and evicts removed members', async () => {
    const [ownerRes, memberRes, outsiderRes] = await Promise.all([
      request(app).post('/api/v1/auth/register').send({
        name: 'WS Owner',
        email: `ws.owner.${Date.now()}@test.dev`,
        password: 'StrongPassword@2026!',
      }),
      request(app).post('/api/v1/auth/register').send({
        name: 'WS Member',
        email: `ws.member.${Date.now()}@test.dev`,
        password: 'StrongPassword@2026!',
      }),
      request(app).post('/api/v1/auth/register').send({
        name: 'WS Outsider',
        email: `ws.outsider.${Date.now()}@test.dev`,
        password: 'StrongPassword@2026!',
      }),
    ]);

    const ownerToken = ownerRes.body.data.accessToken as string;
    const memberToken = memberRes.body.data.accessToken as string;
    const memberEmail = memberRes.body.data.user.email as string;
    const memberId = memberRes.body.data.user.id as string;
    const outsiderToken = outsiderRes.body.data.accessToken as string;

    const proj = await request(app)
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Realtime Board' });
    const projectId = proj.body.data.id as string;

    await request(app)
      .post(`/api/v1/projects/${projectId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: memberEmail, role: 'member' });

    const board = await request(app)
      .get(`/api/v1/projects/${projectId}/board`)
      .set('Authorization', `Bearer ${ownerToken}`);
    const todoListId = board.body.data.lists[0].id as string;
    const doneListId = board.body.data.lists[3].id as string;

    const task = await request(app)
      .post(`/api/v1/projects/${projectId}/lists/${todoListId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Realtime Sync Card' });
    const taskId = task.body.data.id as string;

    const connectClient = (token: string) =>
      new Promise<Socket>((resolve, reject) => {
        const s = ioc(baseUrl, {
          auth: { token },
          transports: ['websocket'],
          reconnection: false,
        });
        s.on('connect', () => resolve(s));
        s.on('connect_error', reject);
      });

    const [memberSocket, outsiderSocket] = await Promise.all([
      connectClient(memberToken),
      connectClient(outsiderToken),
    ]);

    try {
      // Outsider attempting to join project room MUST be denied (FORBIDDEN)
      const outsiderJoin = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
        outsiderSocket.emit('join_project_room', { projectId }, resolve);
      });
      expect(outsiderJoin.ok).toBe(false);
      expect(outsiderJoin.error).toBe('FORBIDDEN');

      // Authorized member joins project room
      const memberJoin = await new Promise<{ ok: boolean }>((resolve) => {
        memberSocket.emit('join_project_room', { projectId }, resolve);
      });
      expect(memberJoin.ok).toBe(true);

      // Listen for real-time task_moved delta broadcast
      const movedPromise = new Promise<{ taskId: string; toListId: string }>((resolve) => {
        memberSocket.once('task_moved', resolve);
      });

      const moveRes = await request(app)
        .patch(`/api/v1/projects/${projectId}/tasks/${taskId}/move`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ targetListId: doneListId, version: 1 });
      expect(moveRes.status).toBe(200);

      const movedEvent = await movedPromise;
      expect(movedEvent.taskId).toBe(taskId);
      expect(movedEvent.toListId).toBe(doneListId);

      // Zero-Trust Revocation: removing member immediately emits membership_revoked
      const revokedPromise = new Promise<{ projectId: string }>((resolve) => {
        memberSocket.once('membership_revoked', resolve);
      });

      const removeRes = await request(app)
        .delete(`/api/v1/projects/${projectId}/members/${memberId}`)
        .set('Authorization', `Bearer ${ownerToken}`);
      expect(removeRes.status).toBe(200);

      const revoked = await revokedPromise;
      expect(revoked.projectId).toBe(projectId);
    } finally {
      memberSocket.disconnect();
      outsiderSocket.disconnect();
    }
  });
});
