import type { ReadingSlot } from '@prisma/client';
import { reminderSchedules } from '../reminder.config';
import type { ReminderUser } from '../reminder.types';

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character] ?? character;
  });
}

export function createReadingReminderTemplate(
  user: ReminderUser,
  slot: ReadingSlot,
  date: string,
): { subject: string; text: string; html: string } {
  const label = reminderSchedules.find((schedule) => schedule.slot === slot)?.label;
  if (!label) {
    throw new Error(`No email label configured for reading slot ${slot}`);
  }

  const safeName = escapeHtml(user.name);
  const safeLabel = escapeHtml(label);
  const safeDate = escapeHtml(date);
  const text = `Hello ${user.name}, please record your ${label} glucose reading for ${date} in Sweety Blood Glucose Tracker.`;

  return {
    subject: `Reminder: record your ${label} glucose reading`,
    text,
    html: `<p>Hello ${safeName},</p><p>Please record your <strong>${safeLabel}</strong> glucose reading for ${safeDate} in Sweety Blood Glucose Tracker.</p>`,
  };
}
