import type { ReadingSlot } from '@prisma/client';
import { env } from '../../../config/env';
import { logger } from '../../../config/logger';
import { reminderSchedules } from '../reminder.config';

export interface ReminderScheduleQueue {
  upsertJobScheduler(
    schedulerId: string,
    repeatOptions: { pattern: string; tz: string },
    jobTemplate: {
      name: string;
      data: { type: 'schedule'; slot: ReadingSlot };
      opts: {
        attempts: number;
        backoff: { type: 'exponential'; delay: number };
        removeOnComplete: boolean;
        removeOnFail: { age: number; count: number };
      };
    },
  ): Promise<unknown>;
}

export async function scheduleReminderJobs(queue: ReminderScheduleQueue): Promise<void> {
  for (const schedule of reminderSchedules) {
    const [hour, minute] = schedule.time.split(':');
    if (hour === undefined || minute === undefined) {
      throw new Error(`Invalid reminder time configured for ${schedule.slot}`);
    }

    await queue.upsertJobScheduler(
      `daily-reminder-${schedule.slot}`,
      { pattern: `${minute} ${hour} * * *`, tz: env.APP_TIMEZONE },
      {
        name: 'schedule-slot-reminders',
        data: { type: 'schedule', slot: schedule.slot },
        opts: {
          attempts: 5,
          backoff: { type: 'exponential', delay: 5_000 },
          removeOnComplete: true,
          removeOnFail: { age: 24 * 60 * 60, count: 1000 },
        },
      },
    );

    logger.info(
      { slot: schedule.slot, time: schedule.time, timeZone: env.APP_TIMEZONE },
      'Reminder schedule registered',
    );
  }
}
