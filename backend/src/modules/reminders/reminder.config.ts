import type { ReadingSlot } from '@prisma/client';
import { env } from '../../config/env';

export { getDateInTimezone } from '../../config/timezone';

export interface ReminderSchedule {
  slot: ReadingSlot;
  label: string;
  time: string;
}

export const reminderSchedules: ReminderSchedule[] = [
  { slot: 'MORNING', label: 'Morning (fasting)', time: env.REMINDER_MORNING_TIME },
  { slot: 'AFTERNOON', label: 'After breakfast', time: env.REMINDER_AFTER_BREAKFAST_TIME },
  { slot: 'EVENING', label: 'After lunch', time: env.REMINDER_AFTER_LUNCH_TIME },
  { slot: 'NIGHT', label: 'After dinner', time: env.REMINDER_AFTER_DINNER_TIME },
];

export function toReadingDate(date: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error(`Invalid reminder date: ${date}`);
  }

  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new Error(`Invalid reminder date: ${date}`);
  }
  return parsed;
}
