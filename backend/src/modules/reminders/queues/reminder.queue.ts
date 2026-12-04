import { Queue } from 'bullmq';
import type { ReadingSlot } from '@prisma/client';
import { env } from '../../../config/env';
import type { ReminderJobData, ReminderJobQueue } from '../reminder.types';

export const REMINDER_QUEUE_NAME = 'glucose-reading-reminders';
export const REMINDER_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: 'exponential' as const, delay: 5_000 },
  removeOnComplete: true,
  removeOnFail: { age: 24 * 60 * 60, count: 1000 },
};

export function createReminderConnection() {
  return {
    host: env.REDIS_HOST,
    port: env.REDIS_PORT,
    ...(env.REDIS_PASSWORD ? { password: env.REDIS_PASSWORD } : {}),
    maxRetriesPerRequest: null,
  };
}

export function createReminderQueue(): Queue<ReminderJobData> {
  return new Queue<ReminderJobData>(REMINDER_QUEUE_NAME, {
    connection: createReminderConnection(),
    defaultJobOptions: REMINDER_JOB_OPTIONS,
  });
}

export class BullReminderJobQueue implements ReminderJobQueue {
  constructor(private readonly queue: Queue<ReminderJobData>) {}

  async enqueueReminder(userId: string, date: string, slot: ReadingSlot): Promise<void> {
    await this.queue.add(
      'send-reminder',
      { type: 'send', userId, date, slot },
      { jobId: `reminder_${userId}_${date}_${slot}` },
    );
  }
}
