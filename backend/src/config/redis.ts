import Redis from 'ioredis';
import { env } from './env';
import { logger } from './logger';

export const redis = new Redis(env.REDIS_URL, {
  lazyConnect: true,
  enableOfflineQueue: false,
  maxRetriesPerRequest: 1,
  retryStrategy: (attempt) => Math.min(attempt * 250, 3000),
});

redis.on('connect', () => logger.info('Redis connection established'));
redis.on('ready', () => logger.info('Redis client ready'));
redis.on('error', (error: Error) => logger.warn({ err: error }, 'Redis connection error'));
redis.on('end', () => logger.info('Redis connection closed'));

export function connectRedis(): void {
  if (redis.status === 'wait') {
    void redis.connect().catch((error: unknown) => {
      logger.warn({ err: error }, 'Unable to establish initial Redis connection');
    });
  }
}

export async function closeRedis(): Promise<void> {
  if (redis.status === 'ready') {
    await redis.quit();
  } else {
    redis.disconnect();
  }
}
