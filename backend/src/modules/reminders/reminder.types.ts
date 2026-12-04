import type { ReadingSlot } from '@prisma/client';

export type ReminderJobData =
  | {
      type: 'schedule';
      slot: ReadingSlot;
    }
  | {
      type: 'send';
      userId: string;
      date: string;
      slot: ReadingSlot;
    };

export interface ReminderUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
}

export interface ReminderEmail {
  user: ReminderUser;
  date: string;
  slot: ReadingSlot;
}

export interface ReminderRepository {
  listUsers(): Promise<ReminderUser[]>;
  findUser(userId: string): Promise<ReminderUser | null>;
  hasReading(userId: string, date: Date, slot: ReadingSlot): Promise<boolean>;
  claimDelivery(userId: string, date: Date, slot: ReadingSlot): Promise<boolean>;
  markDeliverySent(userId: string, date: Date, slot: ReadingSlot): Promise<void>;
  markDeliverySkipped(userId: string, date: Date, slot: ReadingSlot): Promise<void>;
  markDeliveryFailed(userId: string, date: Date, slot: ReadingSlot, error: string): Promise<void>;
}

export interface ReminderJobQueue {
  enqueueReminder(userId: string, date: string, slot: ReadingSlot): Promise<void>;
}

export interface ReminderEmailSender {
  sendReadingReminder(reminder: ReminderEmail): Promise<void>;
}
