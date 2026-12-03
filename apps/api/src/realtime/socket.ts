import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { socketProjectRoomSchema } from '@pmt/shared';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { getCache, getRedisClient } from '../config/cache';
import { verifyAccessToken } from '../middlewares/auth';
import { resolveProjectRole } from '../middlewares/rbac';

interface AuthenticatedSocket extends Socket {
  data: {
    userId: string;
    email: string;
    name: string;
  };
}

let ioInstance: Server | null = null;

export function initSocketServer(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    cors: {
      origin: env.CORS_ORIGINS,
      credentials: true,
    },
    maxHttpBufferSize: 16 * 1024, // 16KB cap prevents socket payload DoS
    pingTimeout: 20_000,
    pingInterval: 25_000,
  });

  // Attach Redis Pub/Sub adapter automatically when Redis is enabled (Horizontal Scaling ready)
  const redisClient = getRedisClient();
  if (redisClient) {
    const pubClient = redisClient.duplicate();
    const subClient = redisClient.duplicate();
    io.adapter(createAdapter(pubClient, subClient));
    logger.info('Socket.io Redis adapter initialized');
  }

  // Mandatory JWT authentication during WebSocket handshake
  io.use((socket, next) => {
    try {
      const authToken =
        (typeof socket.handshake.auth?.token === 'string' && socket.handshake.auth.token) ||
        (typeof socket.handshake.headers.authorization === 'string' &&
        socket.handshake.headers.authorization.startsWith('Bearer ')
          ? socket.handshake.headers.authorization.slice(7)
          : '');

      if (!authToken) {
        return next(new Error('UNAUTHORIZED'));
      }

      const payload = verifyAccessToken(authToken);
      (socket as AuthenticatedSocket).data = {
        userId: payload.sub,
        email: payload.email,
        name: payload.name,
      };
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (rawSocket) => {
    const socket = rawSocket as AuthenticatedSocket;
    const { userId } = socket.data;

    // Join personal notification channel automatically
    void socket.join(`user_${userId}`);

    // Per-socket event flood protection
    const checkSocketRateLimit = async (): Promise<boolean> => {
      const { count } = await getCache().incrementWindow(`ws_rl:${userId}`, 10);
      return count <= 40; // max 40 client socket events per 10 seconds
    };

    socket.on('join_project_room', async (rawPayload: unknown, ack?: (res: { ok: boolean; error?: string }) => void) => {
      try {
        if (!(await checkSocketRateLimit())) {
          ack?.({ ok: false, error: 'RATE_LIMITED' });
          return;
        }
        const parsed = socketProjectRoomSchema.safeParse(rawPayload);
        if (!parsed.success) {
          ack?.({ ok: false, error: 'INVALID_PROJECT_ID' });
          return;
        }

        const { projectId } = parsed.data;
        const role = await resolveProjectRole(projectId, userId);
        if (!role) {
          logger.warn({ userId, projectId }, 'Blocked unauthorized Socket room join attempt');
          ack?.({ ok: false, error: 'FORBIDDEN' });
          return;
        }

        await socket.join(`project_${projectId}`);
        ack?.({ ok: true });
      } catch (err) {
        logger.error({ err, userId }, 'Socket join_project_room error');
        ack?.({ ok: false, error: 'INTERNAL_ERROR' });
      }
    });

    socket.on('leave_project_room', async (rawPayload: unknown) => {
      const parsed = socketProjectRoomSchema.safeParse(rawPayload);
      if (!parsed.success) return;
      await socket.leave(`project_${parsed.data.projectId}`);
    });
  });

  ioInstance = io;
  return io;
}

export function getSocketServer(): Server | null {
  return ioInstance;
}

export function emitToProject(
  projectId: string,
  event: string,
  payload: unknown,
  excludeSocketId?: string
) {
  if (!ioInstance) return;
  const room = `project_${projectId}`;
  if (excludeSocketId) {
    ioInstance.to(room).except(excludeSocketId).emit(event, payload);
  } else {
    ioInstance.to(room).emit(event, payload);
  }
}

export function emitToUser(userId: string, event: string, payload: unknown) {
  if (!ioInstance) return;
  ioInstance.to(`user_${userId}`).emit(event, payload);
}

/**
 * Immediately evicts a removed member from a project's Socket room (Zero-Trust Revocation).
 */
export async function revokeUserFromProjectRoom(projectId: string, userId: string): Promise<void> {
  if (!ioInstance) return;
  const room = `project_${projectId}`;
  const userRoom = `user_${userId}`;
  const sockets = await ioInstance.in(userRoom).fetchSockets();
  for (const s of sockets) {
    s.leave(room);
  }
  ioInstance.to(userRoom).emit('membership_revoked', { projectId });
}
