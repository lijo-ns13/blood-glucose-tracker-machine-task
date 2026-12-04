import { Prisma, type ReadingSlot } from '@prisma/client';
import { prisma } from '../../../config/database';
import type { ReminderRepository, ReminderUser } from '../reminder.types';

const DELIVERY_LEASE_MILLISECONDS = 2 * 60 * 1000;

export class PrismaReminderRepository implements ReminderRepository {
  async listUsers(): Promise<ReminderUser[]> {
    return prisma.user.findMany({
      where: { emailVerified: true },
      select: { id: true, name: true, email: true, emailVerified: true },
    });
  }

  async findUser(userId: string): Promise<ReminderUser | null> {
    return prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, emailVerified: true },
    });
  }

  async hasReading(userId: string, date: Date, slot: ReadingSlot): Promise<boolean> {
    const reading = await prisma.glucoseReading.findUnique({
      where: { userId_date_slot: { userId, date, slot } },
      select: { id: true },
    });
    return reading !== null;
  }

  async claimDelivery(userId: string, date: Date, slot: ReadingSlot): Promise<boolean> {
    try {
      await prisma.reminderDelivery.create({
        data: { userId, date, slot },
      });
    } catch (error: unknown) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
        throw error;
      }
    }

    const staleBefore = new Date(Date.now() - DELIVERY_LEASE_MILLISECONDS);
    const claim = await prisma.reminderDelivery.updateMany({
      where: {
        userId,
        date,
        slot,
        OR: [
          { status: { in: ['PENDING', 'FAILED'] } },
          { status: 'PROCESSING', updatedAt: { lt: staleBefore } },
        ],
      },
      data: { status: 'PROCESSING', lastError: null, sentAt: null },
    });
    return claim.count === 1;
  }

  async markDeliverySent(userId: string, date: Date, slot: ReadingSlot): Promise<void> {
    await prisma.reminderDelivery.update({
      where: { userId_date_slot: { userId, date, slot } },
      data: { status: 'SENT', sentAt: new Date(), lastError: null },
    });
  }

  async markDeliverySkipped(userId: string, date: Date, slot: ReadingSlot): Promise<void> {
    await prisma.reminderDelivery.update({
      where: { userId_date_slot: { userId, date, slot } },
      data: { status: 'SKIPPED', lastError: null },
    });
  }

  async markDeliveryFailed(
    userId: string,
    date: Date,
    slot: ReadingSlot,
    error: string,
  ): Promise<void> {
    await prisma.reminderDelivery.update({
      where: { userId_date_slot: { userId, date, slot } },
      data: { status: 'FAILED', lastError: error.slice(0, 1000) },
    });
  }
}
