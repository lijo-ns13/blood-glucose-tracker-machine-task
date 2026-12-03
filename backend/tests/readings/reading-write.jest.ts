import { describe, expect, it, jest } from '@jest/globals';
import type { GlucoseReading } from '@prisma/client';
import { ForbiddenError, NotFoundError } from '../../src/common/errors/AppError';
import { createReadingSchema } from '../../src/modules/readings/dto/reading-write.validation';
import type { ReadingRepository } from '../../src/modules/readings/repositories/reading.repository';
import { ReadingService } from '../../src/modules/readings/services/reading.service';

const userId = 'c0d3a2aa-2189-4c73-b56b-9a4f03991234';
const readingId = '7bd2e191-ae09-4a57-8937-9e90dd429a71';

function todayUtc(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function readingOn(date = todayUtc()): GlucoseReading {
  return {
    id: readingId,
    userId,
    date,
    slot: 'MORNING',
    value: 110,
    createdAt: new Date('2026-12-03T08:00:00.000Z'),
    updatedAt: new Date('2026-12-03T08:00:00.000Z'),
  };
}

function writeInput(date = todayUtc()) {
  return { date, slot: 'MORNING' as const, value: 110 };
}

function makeRepository(overrides: Partial<ReadingRepository> = {}) {
  const repository = {
    listByUser: jest.fn<ReadingRepository['listByUser']>().mockResolvedValue({
      readings: [],
      totalRecords: 0,
    }),
    countByUserAndDate: jest.fn<ReadingRepository['countByUserAndDate']>().mockResolvedValue(0),
    findByUserDateAndSlot: jest
      .fn<ReadingRepository['findByUserDateAndSlot']>()
      .mockResolvedValue(null),
    findByIdForUser: jest.fn<ReadingRepository['findByIdForUser']>().mockResolvedValue(readingOn()),
    create: jest.fn<ReadingRepository['create']>().mockResolvedValue(readingOn()),
    updateByIdForUser: jest
      .fn<ReadingRepository['updateByIdForUser']>()
      .mockResolvedValue(readingOn()),
    ...overrides,
  };
  return repository satisfies ReadingRepository;
}

describe('reading write validation', () => {
  it('accepts valid today reading values and rejects invalid values or dates', () => {
    const date = todayUtc().toISOString().slice(0, 10);
    expect(
      createReadingSchema.safeParse({ body: { date, slot: 'NIGHT', value: 600 } }).success,
    ).toBe(true);
    expect(
      createReadingSchema.safeParse({ body: { date, slot: 'NIGHT', value: 39 } }).success,
    ).toBe(false);
    expect(
      createReadingSchema.safeParse({ body: { date: '2026-02-30', slot: 'NIGHT', value: 100 } })
        .success,
    ).toBe(false);
    expect(
      createReadingSchema.safeParse({ body: { date, slot: 'AFTER_BREAKFAST', value: 100 } })
        .success,
    ).toBe(false);
  });
});

describe('reading write service', () => {
  it('creates a reading for the authenticated user and enforces the daily maximum', async () => {
    const repository = makeRepository();
    const service = new ReadingService(repository);

    await service.createTodayReading(userId, writeInput());

    expect(repository.countByUserAndDate).toHaveBeenCalledWith(userId, todayUtc());
    expect(repository.create).toHaveBeenCalledWith({ ...writeInput(), userId });

    const fullDayRepository = makeRepository({
      countByUserAndDate: jest.fn<ReadingRepository['countByUserAndDate']>().mockResolvedValue(4),
    });
    await expect(
      new ReadingService(fullDayRepository).createTodayReading(userId, writeInput()),
    ).rejects.toMatchObject({ code: 'MAX_READINGS_PER_DAY' });
    expect(fullDayRepository.create).not.toHaveBeenCalled();
  });

  it('rejects duplicate slots and dates other than today', async () => {
    const duplicateRepository = makeRepository({
      findByUserDateAndSlot: jest
        .fn<ReadingRepository['findByUserDateAndSlot']>()
        .mockResolvedValue(readingOn()),
    });
    await expect(
      new ReadingService(duplicateRepository).createTodayReading(userId, writeInput()),
    ).rejects.toMatchObject({ code: 'DUPLICATE_SLOT' });

    const yesterday = todayUtc();
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    await expect(
      new ReadingService(makeRepository()).createTodayReading(userId, writeInput(yesterday)),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('updates only an owned reading from today and excludes itself from duplicate checks', async () => {
    const repository = makeRepository();
    await new ReadingService(repository).updateTodayReading(userId, readingId, {
      ...writeInput(),
      slot: 'EVENING',
      value: 130,
    });

    expect(repository.findByIdForUser).toHaveBeenCalledWith(readingId, userId);
    expect(repository.findByUserDateAndSlot).toHaveBeenCalledWith(
      userId,
      todayUtc(),
      'EVENING',
      readingId,
    );
    expect(repository.updateByIdForUser).toHaveBeenCalledWith(readingId, userId, {
      ...writeInput(),
      slot: 'EVENING',
      value: 130,
    });

    const notOwned = makeRepository({
      findByIdForUser: jest.fn<ReadingRepository['findByIdForUser']>().mockResolvedValue(null),
    });
    await expect(
      new ReadingService(notOwned).updateTodayReading(userId, readingId, writeInput()),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('rejects updates to historical readings and conflicts with a slot used by another reading', async () => {
    const yesterday = todayUtc();
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const historical = makeRepository({
      findByIdForUser: jest
        .fn<ReadingRepository['findByIdForUser']>()
        .mockResolvedValue(readingOn(yesterday)),
    });
    await expect(
      new ReadingService(historical).updateTodayReading(userId, readingId, writeInput()),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const duplicate = makeRepository({
      findByUserDateAndSlot: jest
        .fn<ReadingRepository['findByUserDateAndSlot']>()
        .mockResolvedValue(readingOn()),
    });
    await expect(
      new ReadingService(duplicate).updateTodayReading(userId, readingId, {
        ...writeInput(),
        slot: 'NIGHT',
      }),
    ).rejects.toMatchObject({ code: 'DUPLICATE_SLOT' });
  });
});
