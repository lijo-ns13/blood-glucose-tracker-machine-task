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
import { getReportWindow, ReportService } from '../../src/modules/reports/services/report.service';

const userId = 'c0d3a2aa-2189-4c73-b56b-9a4f03991234';

describe('report query validation', () => {
  it('accepts supported periods and rejects unknown values', () => {
    expect(reportQuerySchema.safeParse({ query: { period: 'day' } }).success).toBe(true);
    expect(reportQuerySchema.safeParse({ query: { period: 'week' } }).success).toBe(true);
    expect(reportQuerySchema.safeParse({ query: { period: 'year' } }).success).toBe(true);
    expect(reportQuerySchema.safeParse({ query: { period: 'month' } }).success).toBe(false);
    expect(reportQuerySchema.safeParse({ query: {} }).success).toBe(false);
  });
});

describe('report date windows', () => {
  const now = new Date('2026-12-03T19:45:00.000Z');

  it('uses today, the trailing seven calendar days, and the trailing twelve calendar months', () => {
    expect(getReportWindow('day', now)).toEqual({
      startDate: new Date('2026-12-03T00:00:00.000Z'),
      endDate: new Date('2026-12-03T00:00:00.000Z'),
    });
    expect(getReportWindow('week', now)).toEqual({
      startDate: new Date('2026-11-27T00:00:00.000Z'),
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
    const service = new ReportService(repository, () => new Date('2026-12-03T19:45:00.000Z'));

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

  it('requires authentication for report endpoints', async () => {
    await request(createApp()).get('/api/v1/reports?period=day').expect(401);
    await request(createApp())
      .get('/api/v1/reports?period=day')
      .set('Authorization', `Bearer ${signAccessToken(userId)}`)
      .query({ userId })
      .expect(400);
  });
});
