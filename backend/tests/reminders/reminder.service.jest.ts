import { describe, expect, it, jest } from '@jest/globals';
import type { ReadingSlot } from '@prisma/client';
import { REMINDER_JOB_OPTIONS } from '../../src/modules/reminders/queues/reminder.queue';
import { getDateInTimezone } from '../../src/config/timezone';
import { ReminderService } from '../../src/modules/reminders/services/reminder.service';
import type {
  ReminderEmailSender,
  ReminderJobData,
  ReminderJobQueue,
  ReminderRepository,
  ReminderUser,
} from '../../src/modules/reminders/reminder.types';

const user: ReminderUser = {
  id: 'c0d3a2aa-2189-4c73-b56b-9a4f03991234',
  name: 'Test User',
  email: 'test@example.com',
  emailVerified: true,
};
const date = '2026-12-04';
const readingDate = new Date(`${date}T00:00:00.000Z`);

function createHarness(currentUser: ReminderUser = user) {
  const readings = new Set<string>();
  const deliveries = new Map<string, 'PROCESSING' | 'SENT' | 'SKIPPED' | 'FAILED'>();
  const key = (userId: string, readingDay: Date, slot: ReadingSlot) =>
    `${userId}:${readingDay.toISOString().slice(0, 10)}:${slot}`;
  const repository: ReminderRepository = {
    listUsers: jest.fn<ReminderRepository['listUsers']>().mockResolvedValue([currentUser]),
    findUser: jest.fn<ReminderRepository['findUser']>().mockResolvedValue(currentUser),
    hasReading: jest
      .fn<ReminderRepository['hasReading']>()
      .mockImplementation(async (userId, readingDay, slot) =>
        readings.has(key(userId, readingDay, slot)),
      ),
    claimDelivery: jest
      .fn<ReminderRepository['claimDelivery']>()
      .mockImplementation(async (userId, readingDay, slot) => {
        const deliveryKey = key(userId, readingDay, slot);
        const status = deliveries.get(deliveryKey);
        if (status === 'PROCESSING' || status === 'SENT' || status === 'SKIPPED') {
          return false;
        }
        deliveries.set(deliveryKey, 'PROCESSING');
        return true;
      }),
    markDeliverySent: jest
      .fn<ReminderRepository['markDeliverySent']>()
      .mockImplementation(async (userId, readingDay, slot) => {
        deliveries.set(key(userId, readingDay, slot), 'SENT');
      }),
    markDeliverySkipped: jest
      .fn<ReminderRepository['markDeliverySkipped']>()
      .mockImplementation(async (userId, readingDay, slot) => {
        deliveries.set(key(userId, readingDay, slot), 'SKIPPED');
      }),
    markDeliveryFailed: jest
      .fn<ReminderRepository['markDeliveryFailed']>()
      .mockImplementation(async (userId, readingDay, slot) => {
        deliveries.set(key(userId, readingDay, slot), 'FAILED');
      }),
  };
  const sendReadingReminder = jest
    .fn<ReminderEmailSender['sendReadingReminder']>()
    .mockResolvedValue();
  const enqueueReminder = jest.fn<ReminderJobQueue['enqueueReminder']>().mockResolvedValue();
  const service = new ReminderService(
    repository,
    { sendReadingReminder },
    { enqueueReminder },
    () => new Date(`${date}T12:00:00.000Z`),
  );

  return {
    service,
    repository,
    sendReadingReminder,
    enqueueReminder,
    readings,
    deliveries,
    key,
  };
}

function sendJob(slot: ReadingSlot = 'MORNING'): ReminderJobData {
  return { type: 'send', userId: user.id, date, slot };
}

describe('glucose reading reminders', () => {
  it('uses the configured timezone when deriving the date for a scheduled reminder', () => {
    expect(getDateInTimezone(new Date('2026-12-03T23:00:00.000Z'), 'Asia/Kolkata')).toBe(
      '2026-12-04',
    );
  });

  it('uses the scheduled occurrence date when a recurring job is processed late', async () => {
    const harness = createHarness();

    await harness.service.process(
      { type: 'schedule', slot: 'MORNING' },
      new Date('2026-12-03T02:00:00.000Z'),
    );

    expect(harness.enqueueReminder).toHaveBeenCalledWith(user.id, '2026-12-03', 'MORNING');
  });

  it('does not send an email when a Morning reading is already recorded', async () => {
    const harness = createHarness();
    harness.readings.add(harness.key(user.id, readingDate, 'MORNING'));

    await harness.service.process(sendJob());

    expect(harness.sendReadingReminder).not.toHaveBeenCalled();
    expect(harness.repository.claimDelivery).not.toHaveBeenCalled();
  });

  it('does not send a reminder to an unverified user', async () => {
    const harness = createHarness({ ...user, emailVerified: false });

    await harness.service.process(sendJob());

    expect(harness.sendReadingReminder).not.toHaveBeenCalled();
    expect(harness.repository.claimDelivery).not.toHaveBeenCalled();
  });

  it('sends and persists a reminder when the Morning reading is missing', async () => {
    const harness = createHarness();

    await harness.service.process(sendJob());

    expect(harness.sendReadingReminder).toHaveBeenCalledWith({
      user,
      date,
      slot: 'MORNING',
    });
    expect(harness.repository.markDeliverySent).toHaveBeenCalledWith(
      user.id,
      readingDate,
      'MORNING',
    );
  });

  it('does not send duplicate emails for duplicate reminder jobs', async () => {
    const harness = createHarness();

    await Promise.all([harness.service.process(sendJob()), harness.service.process(sendJob())]);

    expect(harness.sendReadingReminder).toHaveBeenCalledTimes(1);
  });

  it('marks email failures retryable and succeeds on a later BullMQ attempt', async () => {
    const harness = createHarness();
    const failure = new Error('SMTP temporarily unavailable');
    harness.sendReadingReminder.mockRejectedValueOnce(failure);

    await expect(harness.service.process(sendJob())).rejects.toBe(failure);
    expect(harness.repository.markDeliveryFailed).toHaveBeenCalledWith(
      user.id,
      readingDate,
      'MORNING',
      failure.message,
    );

    await harness.service.process(sendJob());

    expect(harness.sendReadingReminder).toHaveBeenCalledTimes(2);
    expect(harness.repository.markDeliverySent).toHaveBeenCalledTimes(1);
    expect(REMINDER_JOB_OPTIONS).toMatchObject({
      attempts: 5,
      backoff: { type: 'exponential' },
    });
  });

  it('queues and sends reminders for every slot when the user has no readings', async () => {
    const harness = createHarness();
    const slots: ReadingSlot[] = ['MORNING', 'AFTERNOON', 'EVENING', 'NIGHT'];

    for (const slot of slots) {
      await harness.service.process({ type: 'schedule', slot });
    }

    expect(harness.enqueueReminder).toHaveBeenCalledTimes(4);
    for (const slot of slots) {
      expect(harness.enqueueReminder).toHaveBeenCalledWith(user.id, date, slot);
      await harness.service.process(sendJob(slot));
    }
    expect(harness.sendReadingReminder).toHaveBeenCalledTimes(4);
  });

  it('does not send a duplicate after a reading is recorded following a reminder', async () => {
    const harness = createHarness();

    await harness.service.process(sendJob());
    harness.readings.add(harness.key(user.id, readingDate, 'MORNING'));
    await harness.service.process(sendJob());

    expect(harness.sendReadingReminder).toHaveBeenCalledTimes(1);
  });
});
