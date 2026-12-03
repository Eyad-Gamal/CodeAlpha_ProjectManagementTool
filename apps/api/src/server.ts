import http from 'node:http';
import { createApp } from './app';
import { initCache, getCache } from './config/cache';
import { prisma } from './config/db';
import { env } from './config/env';
import { logger } from './config/logger';
import { initSocketServer } from './realtime/socket';

async function bootstrap() {
  await initCache();

  const app = createApp();
  const httpServer = http.createServer(app);
  initSocketServer(httpServer);

  httpServer.listen(env.PORT, () => {
    logger.info(
      {
        port: env.PORT,
        env: env.NODE_ENV,
        cacheMode: getCache().mode,
        corsOrigins: env.CORS_ORIGINS,
      },
      'KanbanFlow API & Socket.io server started'
    );
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Graceful shutdown initiated');
    httpServer.close(async () => {
      await getCache().close();
      await prisma.$disconnect();
      logger.info('Server shutdown complete');
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.fatal({ err }, 'Fatal startup error');
  process.exit(1);
});
