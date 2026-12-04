import { logger } from '../../config/logger';
import { startReminderWorker } from './worker';

async function main(): Promise<void> {
  const runtime = await startReminderWorker();
  logger.info('Reminder worker started');

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'Shutting down reminder worker');
    try {
      await runtime.close();
    } catch (error: unknown) {
      logger.error({ err: error }, 'Error while closing reminder worker');
      process.exitCode = 1;
    }
  };

  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
}

void main().catch((error: unknown) => {
  logger.fatal({ err: error }, 'Unable to start reminder worker');
  process.exitCode = 1;
});
