import { describe, expect, it, jest } from '@jest/globals';
import type { ReadingReportDto } from '../../src/modules/reports/dto/report.dto';
import {
  ReadingReportCache,
  REPORT_CACHE_TTL_SECONDS,
} from '../../src/modules/reports/services/report-cache.service';
import type { RedisReportStore } from '../../src/modules/reports/services/report-cache.service';

const userId = 'c0d3a2aa-2189-4c73-b56b-9a4f03991234';
const otherUserId = 'd0d3a2aa-2189-4c73-b56b-9a4f03998765';
const window = {
  startDate: new Date('2026-12-03T00:00:00.000Z'),
  endDate: new Date('2026-12-03T00:00:00.000Z'),
};

const report: ReadingReportDto = {
  period: 'day',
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

function makeRedisStore() {
  const values = new Map<string, string>();
  const get = jest.fn<RedisReportStore['get']>(async (key) => values.get(key) ?? null);
  const set = jest.fn<RedisReportStore['set']>(async (key, value) => {
    values.set(key, value);
    return 'OK';
  });
  const incr = jest.fn<RedisReportStore['incr']>(async (key) => {
    const next = Number(values.get(key) ?? '0') + 1;
    values.set(key, String(next));
    return next;
  });

  return {
    client: { get, set, incr } satisfies RedisReportStore,
    get,
    set,
    incr,
    values,
  };
}

describe('reading report Redis cache', () => {
  it('uses user, period, and date window in separate report keys', async () => {
    const redisStore = makeRedisStore();
    const cache = new ReadingReportCache(redisStore.client, jest.fn());

    await cache.getReport(userId, 0, 'day', window);
    await cache.getReport(otherUserId, 0, 'day', window);
    await cache.getReport(userId, 0, 'week', window);
    await cache.getReport(userId, 0, 'day', {
      startDate: new Date('2026-12-02T00:00:00.000Z'),
      endDate: new Date('2026-12-03T00:00:00.000Z'),
    });

    const keys = redisStore.get.mock.calls.map(([key]) => key);
    expect(new Set(keys).size).toBe(4);
    expect(keys[0]).toContain(`user:${userId}`);
    expect(keys[1]).toContain(`user:${otherUserId}`);
  });

  it('applies the five-minute TTL when storing a report', async () => {
    const redisStore = makeRedisStore();
    const cache = new ReadingReportCache(redisStore.client, jest.fn());

    await cache.setReport(userId, 2, 'day', window, report);

    expect(redisStore.set).toHaveBeenCalledWith(
      expect.stringContaining(`user:${userId}:g2:day:2026-12-03:2026-12-03`),
      JSON.stringify(report),
      'EX',
      REPORT_CACHE_TTL_SECONDS,
    );
    await expect(cache.getReport(userId, 2, 'day', window)).resolves.toEqual(report);
    expect(REPORT_CACHE_TTL_SECONDS).toBe(300);
  });

  it('increments a per-user generation so old cache keys are no longer used', async () => {
    const redisStore = makeRedisStore();
    const cache = new ReadingReportCache(redisStore.client, jest.fn());

    const originalGeneration = await cache.getGeneration(userId);
    await cache.setReport(userId, originalGeneration ?? 0, 'day', window, report);
    await cache.invalidateUserReports(userId);
    const newGeneration = await cache.getGeneration(userId);

    expect(originalGeneration).toBe(0);
    expect(newGeneration).toBe(1);
    expect(await cache.getReport(userId, newGeneration ?? 0, 'day', window)).toBeNull();
    expect(redisStore.incr).toHaveBeenCalledWith(`reports:v1:user:${userId}:generation`);
  });

  it('logs and tolerates Redis errors during lookup, storage, and invalidation', async () => {
    const redisError = new Error('Redis unavailable');
    const warn = jest.fn();
    const client: RedisReportStore = {
      get: jest.fn<RedisReportStore['get']>().mockRejectedValue(redisError),
      set: jest.fn<RedisReportStore['set']>().mockRejectedValue(redisError),
      incr: jest.fn<RedisReportStore['incr']>().mockRejectedValue(redisError),
    };
    const cache = new ReadingReportCache(client, warn);

    await expect(cache.getGeneration(userId)).resolves.toBeNull();
    await expect(cache.setReport(userId, 0, 'day', window, report)).resolves.toBeUndefined();
    await expect(cache.invalidateUserReports(userId)).resolves.toBeUndefined();

    expect(warn).toHaveBeenCalledTimes(3);
  });

  it('ignores malformed cached JSON instead of returning an invalid report', async () => {
    const client: RedisReportStore = {
      get: jest.fn<RedisReportStore['get']>().mockResolvedValue('{"summary":false}'),
      set: jest.fn<RedisReportStore['set']>().mockResolvedValue('OK'),
      incr: jest.fn<RedisReportStore['incr']>().mockResolvedValue(1),
    };
    const warn = jest.fn();
    const cache = new ReadingReportCache(client, warn);

    await expect(cache.getReport(userId, 0, 'day', window)).resolves.toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
