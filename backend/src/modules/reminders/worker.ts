import { Worker } from 'bullmq';
import { prisma } from '../../config/database';
import { closeEmailTransporter, verifyEmailTransporter } from '../../config/email';
import { logger } from '../../config/logger';
import { PrismaReminderRepository } from './repositories/reminder.repository';
import {
  BullReminderJobQueue,
  createReminderConnection,
  createReminderQueue,
  REMINDER_QUEUE_NAME,
} from './queues/reminder.queue';
import { EmailService } from './services/email.service';
import { ReminderService } from './services/reminder.service';
import type { ReminderJobData } from './reminder.types';
import { scheduleReminderJobs } from './schedulers/reminder.scheduler';
import type { ReminderScheduleQueue } from './schedulers/reminder.scheduler';

export interface ReminderRuntimeQueue extends ReminderScheduleQueue {
  waitUntilReady(): Promise<unknown>;
  close(): Promise<void>;
}

export interface ReminderRuntimeWorker {
  waitUntilReady(): Promise<unknown>;
  close(): Promise<void>;
}

export async function initializeReminderRuntime(
  queue: ReminderRuntimeQueue,
  worker: ReminderRuntimeWorker,
): Promise<{ close: () => Promise<void> }> {
  try {
    await queue.waitUntilReady();
    await worker.waitUntilReady();
    await scheduleReminderJobs(queue);
  } catch (error: unknown) {
    await Promise.allSettled([worker.close(), queue.close()]);
    throw error;
  }

  return {
    close: async () => {
      await Promise.all([worker.close(), queue.close()]);
    },
  };
}

export async function startReminderWorker(): Promise<{
  close: () => Promise<void>;
}> {
  try {
    await verifyEmailTransporter();
  } catch (error: unknown) {
    closeEmailTransporter();
    throw error;
  }
  const emailService = new EmailService();
  const queue = createReminderQueue();
  const reminderService = new ReminderService(
    new PrismaReminderRepository(),
    emailService,
    new BullReminderJobQueue(queue),
  );
  const worker = new Worker<ReminderJobData>(
    REMINDER_QUEUE_NAME,
    async (job) =>
      reminderService.process(
        job.data,
        job.opts.prevMillis === undefined ? undefined : new Date(job.opts.prevMillis),
      ),
    {
      connection: createReminderConnection(),
      concurrency: 5,
    },
  );

  queue.on('error', (error) => {
    logger.error({ err: error }, 'Reminder queue error');
  });
  worker.on('failed', (job, error) => {
    logger.error(
      { jobId: job?.id, jobName: job?.name, attemptsMade: job?.attemptsMade, err: error },
      'Reminder job failed',
    );
  });
  worker.on('error', (error) => {
    logger.error({ err: error }, 'Reminder worker error');
  });

  let runtime: Awaited<ReturnType<typeof initializeReminderRuntime>>;
  try {
    runtime = await initializeReminderRuntime(queue, worker);
  } catch (error: unknown) {
    closeEmailTransporter();
    throw error;
  }
  return {
    close: async () => {
      const results = await Promise.allSettled([runtime.close(), prisma.$disconnect()]);
      closeEmailTransporter();
      const failures = results
        .filter((result): result is PromiseRejectedResult => result.status === 'rejected')
        .map((result) => result.reason);
      if (failures.length > 0) {
        throw new AggregateError(failures, 'Unable to close all reminder worker resources');
      }
    },
  };
}
