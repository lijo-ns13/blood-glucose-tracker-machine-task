import { createServer, type Server } from 'node:http';
import { createApp } from './app';
import { prisma } from './config/database';
import { env } from './config/env';
import { logger } from './config/logger';
import { closeEmailTransporter } from './config/email';
import { closeRedis, connectRedis } from './config/redis';

const app = createApp();
const server: Server = createServer(app);

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, 'Shutting down server');
  server.close(async (error) => {
    if (error) {
      logger.error({ err: error }, 'Error while closing HTTP server');
      process.exitCode = 1;
    }

    closeEmailTransporter();
    const shutdownResults = await Promise.allSettled([prisma.$disconnect(), closeRedis()]);
    for (const result of shutdownResults) {
      if (result.status === 'rejected') {
        logger.error({ err: result.reason }, 'Error while closing a service connection');
        process.exitCode = 1;
      }
    }
    process.exit();
  });

  setTimeout(() => {
    logger.error('Graceful shutdown timeout exceeded');
    process.exit(1);
  }, 10_000).unref();
}

connectRedis();
server.listen(env.PORT, () => {
  logger.info({ port: env.PORT, environment: env.NODE_ENV }, 'Sweety API started');
});

process.once('SIGTERM', () => {
  void shutdown('SIGTERM');
});

process.once('SIGINT', () => {
  void shutdown('SIGINT');
});
