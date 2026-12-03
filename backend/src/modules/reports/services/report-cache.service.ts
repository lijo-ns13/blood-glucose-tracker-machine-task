import { logger } from '../../../config/logger';
import { redis } from '../../../config/redis';
import type { ReadingReportDto } from '../dto/report.dto';
import type { ReportPeriod } from '../dto/report.validation';
import type { ReportWindow } from '../repositories/report.repository';

export const REPORT_CACHE_TTL_SECONDS = 300;

export interface ReportCachePort {
  getGeneration(userId: string): Promise<number | null>;
  getReport(
    userId: string,
    generation: number,
    period: ReportPeriod,
    window: ReportWindow,
  ): Promise<ReadingReportDto | null>;
  setReport(
    userId: string,
    generation: number,
    period: ReportPeriod,
    window: ReportWindow,
    report: ReadingReportDto,
  ): Promise<void>;
  invalidateUserReports(userId: string): Promise<void>;
}

export type ReportCacheInvalidator = Pick<ReportCachePort, 'invalidateUserReports'>;

export interface RedisReportStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, expiry: 'EX', ttlSeconds: number): Promise<string | null>;
  incr(key: string): Promise<number>;
}
type WarningLogger = (error: unknown, message: string) => void;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isNullableNumber(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value));
}

function isReadingReport(value: unknown): value is ReadingReportDto {
  if (!isRecord(value) || !isRecord(value.summary) || !Array.isArray(value.readings)) {
    return false;
  }

  const { summary } = value;
  return (
    (value.period === 'day' ||
      value.period === 'week' ||
      value.period === 'month' ||
      value.period === 'year' ||
      value.period === 'custom') &&
    typeof value.startDate === 'string' &&
    typeof value.endDate === 'string' &&
    typeof summary.totalReadings === 'number' &&
    Number.isInteger(summary.totalReadings) &&
    isNullableNumber(summary.averageValue) &&
    isNullableNumber(summary.minimumValue) &&
    isNullableNumber(summary.maximumValue) &&
    value.readings.every(
      (reading) =>
        isRecord(reading) &&
        typeof reading.id === 'string' &&
        typeof reading.date === 'string' &&
        (reading.slot === 'MORNING' ||
          reading.slot === 'AFTERNOON' ||
          reading.slot === 'EVENING' ||
          reading.slot === 'NIGHT') &&
        typeof reading.value === 'number' &&
        Number.isFinite(reading.value) &&
        typeof reading.createdAt === 'string' &&
        typeof reading.updatedAt === 'string',
    )
  );
}

function generationKey(userId: string): string {
  return `reports:v1:user:${userId}:generation`;
}

function reportKey(
  userId: string,
  generation: number,
  period: ReportPeriod,
  window: ReportWindow,
): string {
  const startDate = window.startDate.toISOString().slice(0, 10);
  const endDate = window.endDate.toISOString().slice(0, 10);
  return `reports:v1:user:${userId}:g${generation}:${period}:${startDate}:${endDate}`;
}

export class ReadingReportCache implements ReportCachePort {
  constructor(
    private readonly client: RedisReportStore,
    private readonly warn: WarningLogger = (error, message) => logger.warn({ err: error }, message),
  ) {}

  async getGeneration(userId: string): Promise<number | null> {
    try {
      const value = await this.client.get(generationKey(userId));
      if (value === null) {
        return 0;
      }

      const generation = Number(value);
      if (!Number.isSafeInteger(generation) || generation < 0) {
        this.warn(new Error('Invalid report cache generation'), 'Unable to read report cache');
        return null;
      }
      return generation;
    } catch (error: unknown) {
      this.warn(error, 'Unable to read report cache generation');
      return null;
    }
  }

  async getReport(
    userId: string,
    generation: number,
    period: ReportPeriod,
    window: ReportWindow,
  ): Promise<ReadingReportDto | null> {
    try {
      const value = await this.client.get(reportKey(userId, generation, period, window));
      if (value === null) {
        return null;
      }

      const parsed: unknown = JSON.parse(value);
      if (!isReadingReport(parsed)) {
        this.warn(
          new Error('Invalid cached report payload'),
          'Ignoring invalid report cache entry',
        );
        return null;
      }
      return parsed;
    } catch (error: unknown) {
      this.warn(error, 'Unable to read cached report');
      return null;
    }
  }

  async setReport(
    userId: string,
    generation: number,
    period: ReportPeriod,
    window: ReportWindow,
    report: ReadingReportDto,
  ): Promise<void> {
    try {
      await this.client.set(
        reportKey(userId, generation, period, window),
        JSON.stringify(report),
        'EX',
        REPORT_CACHE_TTL_SECONDS,
      );
    } catch (error: unknown) {
      this.warn(error, 'Unable to cache report');
    }
  }

  async invalidateUserReports(userId: string): Promise<void> {
    try {
      await this.client.incr(generationKey(userId));
    } catch (error: unknown) {
      this.warn(error, 'Unable to invalidate user report cache');
    }
  }
}

export const reportCache = new ReadingReportCache(redis);
