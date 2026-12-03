import { describe, expect, it, jest } from '@jest/globals';
import type { GlucoseReading } from '@prisma/client';
import request from 'supertest';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/modules/auth/utils/jwt';
import { reportQuerySchema } from '../../src/modules/reports/dto/report.validation';
import type {
  ReportRepository,
  ReportWindow,
} from '../../src/modules/reports/repositories/report.repository';
import type { ReportCachePort } from '../../src/modules/reports/services/report-cache.service';
import { getReportWindow, ReportService } from '../../src/modules/reports/services/report.service';
import { ReadingReportCache } from '../../src/modules/reports/services/report-cache.service';
import type { RedisReportStore } from '../../src/modules/reports/services/report-cache.service';

const userId = 'c0d3a2aa-2189-4c73-b56b-9a4f03991234';

function makeReportCache(overrides: Partial<ReportCachePort> = {}) {
  return {
    getGeneration: jest.fn<ReportCachePort['getGeneration']>().mockResolvedValue(null),
    getReport: jest.fn<ReportCachePort['getReport']>().mockResolvedValue(null),
    setReport: jest.fn<ReportCachePort['setReport']>().mockResolvedValue(),
    invalidateUserReports: jest.fn<ReportCachePort['invalidateUserReports']>().mockResolvedValue(),
    ...overrides,
  } satisfies ReportCachePort;
}

describe('report query validation', () => {
  it('accepts supported periods and rejects unknown values', () => {
    expect(reportQuerySchema.safeParse({ query: { period: 'day' } }).success).toBe(true);
    expect(reportQuerySchema.safeParse({ query: { period: 'week' } }).success).toBe(true);
    expect(reportQuerySchema.safeParse({ query: { period: 'month' } }).success).toBe(true);
    expect(reportQuerySchema.safeParse({ query: { period: 'year' } }).success).toBe(true);
    expect(
      reportQuerySchema.safeParse({
        query: {
          period: 'custom',
          startDate: '2026-11-01',
          endDate: '2026-11-30',
        },
      }).success,
    ).toBe(true);
    expect(
      reportQuerySchema.safeParse({
        query: { period: 'custom', startDate: '2026-11-01' },
      }).success,
    ).toBe(false);
    expect(
      reportQuerySchema.safeParse({
        query: { period: 'day', startDate: '2026-12-03' },
      }).success,
    ).toBe(false);
    expect(
      reportQuerySchema.safeParse({
        query: { period: 'custom', startDate: '2026-02-30', endDate: '2026-03-01' },
      }).success,
    ).toBe(false);
    expect(
      reportQuerySchema.safeParse({
        query: { period: 'custom', startDate: '2026-11-30', endDate: '2026-11-01' },
      }).success,
    ).toBe(false);
    expect(reportQuerySchema.safeParse({ query: {} }).success).toBe(false);
  });
});

describe('report date windows', () => {
  const now = new Date('2026-12-03T19:45:00.000Z');

  it('uses today, calendar week/month windows, and the trailing twelve calendar months', () => {
    expect(getReportWindow('day', now)).toEqual({
      startDate: new Date('2026-12-03T00:00:00.000Z'),
      endDate: new Date('2026-12-03T00:00:00.000Z'),
    });
    expect(getReportWindow('week', now)).toEqual({
      startDate: new Date('2026-11-27T00:00:00.000Z'),
      endDate: new Date('2026-12-03T00:00:00.000Z'),
    });
    expect(getReportWindow('month', now)).toEqual({
      startDate: new Date('2026-12-01T00:00:00.000Z'),
      endDate: new Date('2026-12-03T00:00:00.000Z'),
    });
    expect(getReportWindow('year', now)).toEqual({
      startDate: new Date('2026-01-01T00:00:00.000Z'),
      endDate: new Date('2026-12-03T00:00:00.000Z'),
    });
  });
});

describe('report service', () => {
  it('scopes its query to the authenticated user and returns readings with summary metrics', async () => {
    const reading: GlucoseReading = {
      id: '7bd2e191-ae09-4a57-8937-9e90dd429a71',
      userId,
      date: new Date('2026-12-03T00:00:00.000Z'),
      slot: 'MORNING',
      value: 110,
      createdAt: new Date('2026-12-03T08:00:00.000Z'),
      updatedAt: new Date('2026-12-03T08:00:00.000Z'),
    };
    const getUserReadingsForWindow = jest
      .fn<ReportRepository['getUserReadingsForWindow']>()
      .mockResolvedValue({
        readings: [reading],
        totalReadings: 1,
        averageValue: 110,
        minimumValue: 110,
        maximumValue: 110,
      });
    const repository = { getUserReadingsForWindow } satisfies ReportRepository;
    const service = new ReportService(
      repository,
      makeReportCache(),
      () => new Date('2026-12-03T19:45:00.000Z'),
    );

    const report = await service.getUserReport(userId, 'day');

    expect(getUserReadingsForWindow).toHaveBeenCalledWith(userId, {
      startDate: new Date('2026-12-03T00:00:00.000Z'),
      endDate: new Date('2026-12-03T00:00:00.000Z'),
    } satisfies ReportWindow);
    expect(report).toMatchObject({
      period: 'day',
      startDate: '2026-12-03',
      endDate: '2026-12-03',
      summary: {
        totalReadings: 1,
        averageValue: 110,
        minimumValue: 110,
        maximumValue: 110,
      },
      readings: [{ id: reading.id, slot: 'MORNING', value: 110 }],
    });
  });

  it('passes an inclusive custom date range to the repository', async () => {
    const window = {
      startDate: new Date('2026-11-01T00:00:00.000Z'),
      endDate: new Date('2026-11-15T00:00:00.000Z'),
    };
    const getUserReadingsForWindow = jest
      .fn<ReportRepository['getUserReadingsForWindow']>()
      .mockResolvedValue({
        readings: [],
        totalReadings: 0,
        averageValue: null,
        minimumValue: null,
        maximumValue: null,
      });
    const service = new ReportService(
      { getUserReadingsForWindow } satisfies ReportRepository,
      makeReportCache(),
    );

    await expect(service.getUserReport(userId, 'custom', window)).resolves.toMatchObject({
      period: 'custom',
      startDate: '2026-11-01',
      endDate: '2026-11-15',
    });
    expect(getUserReadingsForWindow).toHaveBeenCalledWith(userId, window);
  });

  it('uses a cached report without querying the repository', async () => {
    const cachedReport = {
      period: 'day' as const,
      startDate: '2026-12-03',
      endDate: '2026-12-03',
      summary: {
        totalReadings: 0,
        averageValue: null,
        minimumValue: null,
        maximumValue: null,
      },
      readings: [],
    };
    const getUserReadingsForWindow = jest
      .fn<ReportRepository['getUserReadingsForWindow']>()
      .mockRejectedValue(new Error('Should not query PostgreSQL on a cache hit'));
    const cache = makeReportCache({
      getGeneration: jest.fn<ReportCachePort['getGeneration']>().mockResolvedValue(3),
      getReport: jest.fn<ReportCachePort['getReport']>().mockResolvedValue(cachedReport),
    });
    const service = new ReportService(
      { getUserReadingsForWindow } satisfies ReportRepository,
      cache,
      () => new Date('2026-12-03T19:45:00.000Z'),
    );

    await expect(service.getUserReport(userId, 'day')).resolves.toEqual(cachedReport);
    expect(getUserReadingsForWindow).not.toHaveBeenCalled();
  });

  it('stores the calculated report after a cache miss', async () => {
    const getUserReadingsForWindow = jest
      .fn<ReportRepository['getUserReadingsForWindow']>()
      .mockResolvedValue({
        readings: [],
        totalReadings: 0,
        averageValue: null,
        minimumValue: null,
        maximumValue: null,
      });
    const cache = makeReportCache({
      getGeneration: jest.fn<ReportCachePort['getGeneration']>().mockResolvedValue(7),
    });
    const service = new ReportService(
      { getUserReadingsForWindow } satisfies ReportRepository,
      cache,
      () => new Date('2026-12-03T19:45:00.000Z'),
    );

    const report = await service.getUserReport(userId, 'day');

    expect(getUserReadingsForWindow).toHaveBeenCalledTimes(1);
    expect(cache.setReport).toHaveBeenCalledWith(
      userId,
      7,
      'day',
      {
        startDate: new Date('2026-12-03T00:00:00.000Z'),
        endDate: new Date('2026-12-03T00:00:00.000Z'),
      },
      report,
    );
  });

  it('falls back to PostgreSQL when Redis GET fails', async () => {
    const repositoryCall = jest
      .fn<ReportRepository['getUserReadingsForWindow']>()
      .mockResolvedValue({
        readings: [],
        totalReadings: 0,
        averageValue: null,
        minimumValue: null,
        maximumValue: null,
      });
    const redis: RedisReportStore = {
      get: jest.fn<RedisReportStore['get']>().mockRejectedValue(new Error('Redis unavailable')),
      set: jest.fn<RedisReportStore['set']>().mockResolvedValue('OK'),
      incr: jest.fn<RedisReportStore['incr']>().mockResolvedValue(1),
    };
    const cache = new ReadingReportCache(redis, jest.fn());
    const service = new ReportService(
      { getUserReadingsForWindow: repositoryCall } satisfies ReportRepository,
      cache,
      () => new Date('2026-12-03T19:45:00.000Z'),
    );

    await expect(service.getUserReport(userId, 'day')).resolves.toMatchObject({
      period: 'day',
      summary: { totalReadings: 0 },
    });
    expect(repositoryCall).toHaveBeenCalledTimes(1);
    expect(redis.set).not.toHaveBeenCalled();
  });

  it('returns a calculated report when Redis SET fails', async () => {
    const repositoryCall = jest
      .fn<ReportRepository['getUserReadingsForWindow']>()
      .mockResolvedValue({
        readings: [],
        totalReadings: 0,
        averageValue: null,
        minimumValue: null,
        maximumValue: null,
      });
    const redis: RedisReportStore = {
      get: jest
        .fn<RedisReportStore['get']>()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null),
      set: jest.fn<RedisReportStore['set']>().mockRejectedValue(new Error('Redis unavailable')),
      incr: jest.fn<RedisReportStore['incr']>().mockResolvedValue(1),
    };
    const cache = new ReadingReportCache(redis, jest.fn());
    const service = new ReportService(
      { getUserReadingsForWindow: repositoryCall } satisfies ReportRepository,
      cache,
      () => new Date('2026-12-03T19:45:00.000Z'),
    );

    await expect(service.getUserReport(userId, 'day')).resolves.toMatchObject({
      period: 'day',
      summary: { totalReadings: 0 },
    });
    expect(repositoryCall).toHaveBeenCalledTimes(1);
  });

  it('requires authentication for report endpoints', async () => {
    await request(createApp()).get('/api/v1/reports?period=day').expect(401);
    await request(createApp())
      .get('/api/v1/reports?period=day')
      .set('Authorization', `Bearer ${signAccessToken(userId)}`)
      .query({ userId })
      .expect(400);
  });
});
