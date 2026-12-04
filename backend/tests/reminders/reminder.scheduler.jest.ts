import { describe, expect, it } from '@jest/globals';
import type { ReadingSlot } from '@prisma/client';
import { env } from '../../src/config/env';
import { reminderSchedules } from '../../src/modules/reminders/reminder.config';
import { scheduleReminderJobs } from '../../src/modules/reminders/schedulers/reminder.scheduler';

describe('reminder recurring schedules', () => {
  it('upserts one timezone-aware recurring schedule per reading slot', async () => {
    const scheduled: Array<{
      id: string;
      pattern: string;
      timeZone: string;
      slot: ReadingSlot;
    }> = [];

    await scheduleReminderJobs({
      async upsertJobScheduler(id, repeatOptions, jobTemplate) {
        scheduled.push({
          id,
          pattern: repeatOptions.pattern,
          timeZone: repeatOptions.tz,
          slot: jobTemplate.data.slot,
        });
      },
    });

    expect(scheduled).toEqual(
      reminderSchedules.map(({ slot, time }) => {
        const [hour, minute] = time.split(':');
        return {
          id: `daily-reminder-${slot}`,
          pattern: `${minute} ${hour} * * *`,
          timeZone: env.APP_TIMEZONE,
          slot,
        };
      }),
    );
  });
});
