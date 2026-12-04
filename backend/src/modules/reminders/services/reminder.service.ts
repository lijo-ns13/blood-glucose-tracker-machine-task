import type { ReadingSlot } from '@prisma/client';
import { logger } from '../../../config/logger';
import { getDateInTimezone, toReadingDate } from '../reminder.config';
import type {
  ReminderEmailSender,
  ReminderJobData,
  ReminderJobQueue,
  ReminderRepository,
} from '../reminder.types';

export class ReminderService {
  constructor(
    private readonly repository: ReminderRepository,
    private readonly emailSender: ReminderEmailSender,
    private readonly queue: ReminderJobQueue,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async process(job: ReminderJobData, scheduledAt?: Date): Promise<void> {
    if (job.type === 'schedule') {
      await this.enqueueSlot(job.slot, scheduledAt ?? this.now());
      return;
    }

    await this.sendReminder(job.userId, job.date, job.slot);
  }

  private async enqueueSlot(slot: ReadingSlot, scheduledAt: Date): Promise<void> {
    const date = getDateInTimezone(scheduledAt);
    const users = await this.repository.listUsers();
    for (const user of users) {
      await this.queue.enqueueReminder(user.id, date, slot);
    }
  }

  private async sendReminder(userId: string, dateString: string, slot: ReadingSlot): Promise<void> {
    const date = toReadingDate(dateString);
    const user = await this.repository.findUser(userId);
    if (!user || !user.emailVerified || (await this.repository.hasReading(userId, date, slot))) {
      return;
    }

    const claimed = await this.repository.claimDelivery(userId, date, slot);
    if (!claimed) {
      return;
    }

    if (await this.repository.hasReading(userId, date, slot)) {
      await this.repository.markDeliverySkipped(userId, date, slot);
      return;
    }

    try {
      await this.emailSender.sendReadingReminder({ user, date: dateString, slot });
      await this.repository.markDeliverySent(userId, date, slot);
      logger.info({ userId, date: dateString, slot }, 'Glucose reading reminder sent');
    } catch (error: unknown) {
      await this.repository.markDeliveryFailed(
        userId,
        date,
        slot,
        error instanceof Error ? error.message : String(error),
      );
      logger.error(
        { err: error, userId, date: dateString, slot },
        'Reminder email delivery failed',
      );
      throw error;
    }
  }
}
