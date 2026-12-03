import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import hpp from 'hpp';
import pinoHttp from 'pino-http';
import { env } from './config/env';
import { logger } from './config/logger';
import { checkDatabaseHealth } from './config/db';
import { getCache } from './config/cache';
import { requestIdMiddleware } from './middlewares/requestId';
import { globalErrorHandler, notFoundHandler } from './middlewares/errorHandler';
import { authRouter } from './modules/auth/auth.routes';
import { projectsRouter, publicProjectsRouter } from './modules/projects/projects.routes';
import { membersRouter } from './modules/members/members.routes';
import { listsRouter } from './modules/lists/lists.routes';
import { projectTasksRouter } from './modules/tasks/tasks.routes';
import { commentsRouter } from './modules/comments/comments.routes';
import { attachmentsRouter } from './modules/attachments/attachments.routes';
import { activitiesRouter } from './modules/activities/activities.routes';
import { notificationsRouter } from './modules/notifications/notifications.routes';
import { ForbiddenError } from './utils/errors';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY ? 1 : false);

  // 1. Correlation Request ID
  app.use(requestIdMiddleware);

  // 2. Hardened Security Headers (Helmet)
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      frameguard: { action: 'deny' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      hsts:
        env.NODE_ENV === 'production'
          ? { maxAge: 31536000, includeSubDomains: true, preload: true }
          : false,
    })
  );

  // Prevent search engine crawlers from indexing API endpoints
  app.use('/api', (_req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    next();
  });

  // 3. Strict CORS Whitelist
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true); // curl / server-to-server / SSR
        if (env.CORS_ORIGINS.includes(origin)) return callback(null, true);
        return callback(new ForbiddenError(`Origin ${origin} is not allowed by CORS policy`));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Request-Id',
        'X-Socket-Id',
        'Idempotency-Key',
        'If-None-Match',
      ],
      exposedHeaders: [
        'ETag',
        'X-Request-Id',
        'RateLimit-Limit',
        'RateLimit-Remaining',
        'RateLimit-Reset',
        'X-Idempotent-Replayed',
      ],
      maxAge: 600,
    })
  );

  // 4. Compression (Performance)
  app.use(compression({ threshold: 1024 }));

  // 5. Strict Body Parsing & HPP Defense
  app.use(cookieParser());
  app.use(express.json({ limit: '50kb', strict: true }));
  app.use(hpp());

  // 6. Structured HTTP Logging with Redaction
  if (env.NODE_ENV !== 'test') {
    app.use(
      pinoHttp({
        logger,
        genReqId: (req) => (req as express.Request).requestId,
        customLogLevel: (_req, res, err) => {
          if (err || res.statusCode >= 500) return 'error';
          if (res.statusCode >= 400) return 'warn';
          return 'info';
        },
      })
    );
  }

  // 7. Health Probes
  app.get('/health/live', (_req, res) => {
    res.status(200).json({ status: 'ok', uptime: Math.round(process.uptime()) });
  });

  app.get('/health/ready', async (_req, res) => {
    const [dbOk, cacheOk] = await Promise.all([checkDatabaseHealth(), getCache().ping()]);
    const status = dbOk && cacheOk ? 200 : 503;
    res.status(status).json({
      status: status === 200 ? 'ready' : 'degraded',
      checks: {
        database: dbOk ? 'up' : 'down',
        cache: { status: cacheOk ? 'up' : 'down', mode: getCache().mode },
      },
    });
  });

  // 8. REST API v1 Routes
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/public/projects', publicProjectsRouter);
  app.use('/api/v1/projects', projectsRouter);
  app.use('/api/v1/projects/:projectId/members', membersRouter);
  app.use('/api/v1/projects/:projectId/lists', listsRouter);
  app.use('/api/v1/projects/:projectId', projectTasksRouter);
  app.use('/api/v1/projects/:projectId', attachmentsRouter);
  app.use('/api/v1/projects/:projectId/tasks/:taskId/comments', commentsRouter);
  app.use('/api/v1/projects/:projectId/activities', activitiesRouter);
  app.use('/api/v1/notifications', notificationsRouter);

  // 9. RFC 7807 Not Found & Global Error Handler
  app.use(notFoundHandler);
  app.use(globalErrorHandler);

  return app;
}
