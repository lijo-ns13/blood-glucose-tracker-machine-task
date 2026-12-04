import { describe, expect, it, jest } from '@jest/globals';
import type { GlucoseReading } from '@prisma/client';
import { ForbiddenError, NotFoundError } from '../../src/common/errors/AppError';
import { createReadingSchema } from '../../src/modules/readings/dto/reading-write.validation';
import type { ReadingRepository } from '../../src/modules/readings/repositories/reading.repository';
import type { ReportCacheInvalidator } from '../../src/modules/reports/services/report-cache.service';
import { ReadingService } from '../../src/modules/readings/services/reading.service';

const userId = 'c0d3a2aa-2189-4c73-b56b-9a4f03991234';
const readingId = '7bd2e191-ae09-4a57-8937-9e90dd429a71';

function todayAppDate(): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.APP_TIMEZONE || 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const values = new Map(parts.map(({ type, value }) => [type, value]));
  return new Date(
    `${values.get('year')}-${values.get('month')}-${values.get('day')}T00:00:00.000Z`,
  );
}

function readingOn(date = todayAppDate()): GlucoseReading {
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

function writeInput(date = todayAppDate()) {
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
    deleteByIdForUser: jest.fn<ReadingRepository['deleteByIdForUser']>().mockResolvedValue(true),
    ...overrides,
  };
  return repository satisfies ReadingRepository;
}

function makeReportCache() {
  return {
    invalidateUserReports: jest
      .fn<ReportCacheInvalidator['invalidateUserReports']>()
      .mockResolvedValue(),
  };
}

describe('reading write validation', () => {
  it('accepts valid today reading values and rejects invalid values or dates', () => {
    const date = todayAppDate().toISOString().slice(0, 10);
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
    const reportCache = makeReportCache();
    const service = new ReadingService(repository, reportCache);

    await service.createTodayReading(userId, writeInput());

    expect(repository.countByUserAndDate).toHaveBeenCalledWith(userId, todayAppDate());
    expect(repository.create).toHaveBeenCalledWith({ ...writeInput(), userId });
    expect(reportCache.invalidateUserReports).toHaveBeenCalledWith(userId);

    const fullDayRepository = makeRepository({
      countByUserAndDate: jest.fn<ReadingRepository['countByUserAndDate']>().mockResolvedValue(4),
    });
    await expect(
      new ReadingService(fullDayRepository, makeReportCache()).createTodayReading(
        userId,
        writeInput(),
      ),
    ).rejects.toMatchObject({ code: 'MAX_READINGS_PER_DAY' });
    expect(fullDayRepository.create).not.toHaveBeenCalled();
  });

  it('rejects duplicate slots and dates other than today', async () => {
    const duplicateRepository = makeRepository({
      findByUserDateAndSlot: jest
        .fn<ReadingRepository['findByUserDateAndSlot']>()
        .mockResolvedValue(readingOn()),
    });
    const reportCache = makeReportCache();
    await expect(
      new ReadingService(duplicateRepository, reportCache).createTodayReading(userId, writeInput()),
    ).rejects.toMatchObject({ code: 'DUPLICATE_SLOT' });
    expect(reportCache.invalidateUserReports).not.toHaveBeenCalled();

    const yesterday = todayAppDate();
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    await expect(
      new ReadingService(makeRepository(), makeReportCache()).createTodayReading(
        userId,
        writeInput(yesterday),
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('updates only an owned reading from today and excludes itself from duplicate checks', async () => {
    const repository = makeRepository();
    const reportCache = makeReportCache();
    await new ReadingService(repository, reportCache).updateTodayReading(userId, readingId, {
      ...writeInput(),
      slot: 'EVENING',
      value: 130,
    });

    expect(repository.findByIdForUser).toHaveBeenCalledWith(readingId, userId);
    expect(repository.findByUserDateAndSlot).toHaveBeenCalledWith(
      userId,
      todayAppDate(),
      'EVENING',
      readingId,
    );
    expect(repository.updateByIdForUser).toHaveBeenCalledWith(readingId, userId, {
      ...writeInput(),
      slot: 'EVENING',
      value: 130,
    });
    expect(reportCache.invalidateUserReports).toHaveBeenCalledWith(userId);

    const notOwned = makeRepository({
      findByIdForUser: jest.fn<ReadingRepository['findByIdForUser']>().mockResolvedValue(null),
    });
    await expect(
      new ReadingService(notOwned, makeReportCache()).updateTodayReading(
        userId,
        readingId,
        writeInput(),
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('rejects updates to historical readings and conflicts with a slot used by another reading', async () => {
    const yesterday = todayAppDate();
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const historical = makeRepository({
      findByIdForUser: jest
        .fn<ReadingRepository['findByIdForUser']>()
        .mockResolvedValue(readingOn(yesterday)),
    });
    await expect(
      new ReadingService(historical, makeReportCache()).updateTodayReading(
        userId,
        readingId,
        writeInput(),
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const duplicate = makeRepository({
      findByUserDateAndSlot: jest
        .fn<ReadingRepository['findByUserDateAndSlot']>()
        .mockResolvedValue(readingOn()),
    });
    await expect(
      new ReadingService(duplicate, makeReportCache()).updateTodayReading(userId, readingId, {
        ...writeInput(),
        slot: 'NIGHT',
      }),
    ).rejects.toMatchObject({ code: 'DUPLICATE_SLOT' });
  });

  it('deletes only an owned reading from today and invalidates after successful deletion', async () => {
    const repository = makeRepository();
    const reportCache = makeReportCache();

    await expect(
      new ReadingService(repository, reportCache).deleteTodayReading(userId, readingId),
    ).resolves.toEqual(readingOn());

    expect(repository.findByIdForUser).toHaveBeenCalledWith(readingId, userId);
    expect(repository.deleteByIdForUser).toHaveBeenCalledWith(readingId, userId);
    expect(reportCache.invalidateUserReports).toHaveBeenCalledWith(userId);
  });

  it('does not invalidate reports when a reading mutation fails', async () => {
    const reportCache = makeReportCache();
    const repository = makeRepository({
      create: jest.fn<ReadingRepository['create']>().mockRejectedValue(new Error('database error')),
    });

    await expect(
      new ReadingService(repository, reportCache).createTodayReading(userId, writeInput()),
    ).rejects.toThrow('database error');
    expect(reportCache.invalidateUserReports).not.toHaveBeenCalled();

    const updateCache = makeReportCache();
    const failedUpdate = makeRepository({
      updateByIdForUser: jest
        .fn<ReadingRepository['updateByIdForUser']>()
        .mockRejectedValue(new Error('database error')),
    });
    await expect(
      new ReadingService(failedUpdate, updateCache).updateTodayReading(
        userId,
        readingId,
        writeInput(),
      ),
    ).rejects.toThrow('database error');
    expect(updateCache.invalidateUserReports).not.toHaveBeenCalled();

    const deleteCache = makeReportCache();
    const failedDelete = makeRepository({
      deleteByIdForUser: jest.fn<ReadingRepository['deleteByIdForUser']>().mockResolvedValue(false),
    });
    await expect(
      new ReadingService(failedDelete, deleteCache).deleteTodayReading(userId, readingId),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(deleteCache.invalidateUserReports).not.toHaveBeenCalled();
  });
});
