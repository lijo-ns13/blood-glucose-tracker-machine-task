import { describe, expect, it, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { createApp } from '../../src/app';
import { validateRequest } from '../../src/common/middleware/validateRequest';
import { signAccessToken } from '../../src/modules/auth/utils/jwt';
import {
  buildReadingOrderBy,
  buildReadingWhere,
} from '../../src/modules/readings/repositories/reading.repository';
import type { ReadingListQuery } from '../../src/modules/readings/dto/reading.validation';
import type {
  ReadingListOptions,
  ReadingRepository,
} from '../../src/modules/readings/repositories/reading.repository';
import type { ReportCacheInvalidator } from '../../src/modules/reports/services/report-cache.service';
import { ReadingService } from '../../src/modules/readings/services/reading.service';
import { readingListQuerySchema } from '../../src/modules/readings/dto/reading.validation';

const userId = 'c0d3a2aa-2189-4c73-b56b-9a4f03991234';

function parseQuery(query: Record<string, string | undefined>) {
  return readingListQuerySchema.safeParse({ query });
}

function validDateRange() {
  const result = parseQuery({
    startDate: '2020-12-01',
    endDate: '2020-12-15',
  });
  if (!result.success) {
    throw new Error('Test query should be valid');
  }
  return result.data.query;
}

describe('GET readings query validation', () => {
  it('uses default pagination and sorting', () => {
    const result = parseQuery({});

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.query).toMatchObject({
        page: 1,
        limit: 10,
        sortBy: 'date',
        sortOrder: 'desc',
      });
    }
  });

  it('accepts custom pagination and ascending or descending order', () => {
    expect(parseQuery({ page: '3', limit: '25', sortOrder: 'asc' }).success).toBe(true);
    expect(parseQuery({ sortOrder: 'desc' }).success).toBe(true);
  });

  it.each([
    { query: { page: '0' } },
    { query: { page: '-1' } },
    { query: { page: '1.5' } },
    { query: { limit: '0' } },
    { query: { limit: '-5' } },
    { query: { limit: '101' } },
    { query: { limit: '2.5' } },
  ])('rejects invalid pagination query %o', ({ query }) => {
    expect(parseQuery(query).success).toBe(false);
  });

  it('rejects pagination offsets that exceed safe integer precision', () => {
    expect(parseQuery({ page: String(Number.MAX_SAFE_INTEGER) }).success).toBe(false);
  });

  it('accepts an exact date and rejects malformed, impossible, and future dates', () => {
    expect(parseQuery({ date: '2020-12-03' }).success).toBe(true);
    expect(parseQuery({ date: '12/03/2020' }).success).toBe(false);
    expect(parseQuery({ date: '2020-02-30' }).success).toBe(false);

    const tomorrow = new Date();
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    expect(parseQuery({ date: tomorrow.toISOString().slice(0, 10) }).success).toBe(false);
  });

  describe('readings route authentication and ownership input', () => {
    it('passes validated query parameters to the route handler', async () => {
      const app = express();
      app.get('/', validateRequest(readingListQuerySchema), (request, response) =>
        response.status(200).json(request.validatedQuery),
      );

      const response = await request(app).get('/').expect(200);

      expect(response.body).toMatchObject({
        page: 1,
        limit: 10,
        sortBy: 'date',
        sortOrder: 'desc',
      });
    });

    it('requires a valid bearer token', async () => {
      await request(createApp()).get('/api/v1/readings').expect(401);
    });

    it('rejects userId as a query parameter even for authenticated requests', async () => {
      const response = await request(createApp())
        .get('/api/v1/readings')
        .set('Authorization', `Bearer ${signAccessToken(userId)}`)
        .query({ userId })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.errors[0].field).toBe('query');
    });
  });

  it('accepts inclusive date ranges and rejects missing, invalid, future, or reversed ranges', () => {
    expect(parseQuery({ startDate: '2020-12-01', endDate: '2020-12-15' }).success).toBe(true);
    expect(parseQuery({ startDate: '2020-12-01' }).success).toBe(false);
    expect(parseQuery({ startDate: '2020-02-30', endDate: '2020-03-01' }).success).toBe(false);
    expect(parseQuery({ startDate: '2020-12-15', endDate: '2020-12-01' }).success).toBe(false);

    const tomorrow = new Date();
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const future = tomorrow.toISOString().slice(0, 10);
    expect(parseQuery({ startDate: future, endDate: future }).success).toBe(false);
  });

  it('validates month/year pairs and rejects invalid or future periods', () => {
    expect(parseQuery({ month: '12', year: '2020' }).success).toBe(true);
    expect(parseQuery({ month: '0', year: '2020' }).success).toBe(false);
    expect(parseQuery({ month: '13', year: '2020' }).success).toBe(false);
    expect(parseQuery({ month: '12' }).success).toBe(false);
    expect(parseQuery({ year: '2020' }).success).toBe(false);
    expect(parseQuery({ month: '1', year: '1899' }).success).toBe(false);
    expect(parseQuery({ month: '1', year: String(new Date().getUTCFullYear() + 1) }).success).toBe(
      false,
    );
  });

  it('validates slots and accepts compatible combined filters', () => {
    expect(parseQuery({ slot: 'AFTERNOON' }).success).toBe(true);
    expect(parseQuery({ slot: 'INVALID' }).success).toBe(false);
    expect(
      parseQuery({
        startDate: '2020-12-01',
        endDate: '2020-12-15',
        slot: 'MORNING',
        page: '2',
        limit: '20',
      }).success,
    ).toBe(true);
    expect(
      parseQuery({ month: '12', year: '2020', slot: 'EVENING', page: '1', limit: '20' }).success,
    ).toBe(true);
  });

  it('rejects incompatible filters and userId query parameters', () => {
    expect(
      parseQuery({ date: '2020-12-03', startDate: '2020-12-01', endDate: '2020-12-15' }).success,
    ).toBe(false);
    expect(parseQuery({ date: '2020-12-03', month: '12', year: '2020' }).success).toBe(false);
    expect(
      parseQuery({
        startDate: '2020-12-01',
        endDate: '2020-12-15',
        month: '12',
        year: '2020',
      }).success,
    ).toBe(false);
    expect(parseQuery({ userId }).success).toBe(false);
  });
});

describe('reading query construction', () => {
  it('always filters by the authenticated owner', () => {
    expect(buildReadingWhere(userId, validDateRange())).toEqual({
      userId,
      date: {
        gte: new Date('2020-12-01T00:00:00.000Z'),
        lte: new Date('2020-12-15T00:00:00.000Z'),
      },
    });
  });

  it('filters a specific date and slot together', () => {
    const { query: parsed } = readingListQuerySchema.parse({
      query: { date: '2020-12-03', slot: 'MORNING' },
    });

    expect(buildReadingWhere(userId, parsed)).toEqual({
      userId,
      date: new Date('2020-12-03T00:00:00.000Z'),
      slot: 'MORNING',
    });
  });

  it('constructs exact UTC calendar-month boundaries', () => {
    const { query: parsed } = readingListQuerySchema.parse({
      query: { month: '2', year: '2020' },
    });

    expect(buildReadingWhere(userId, parsed)).toEqual({
      userId,
      date: {
        gte: new Date('2020-02-01T00:00:00.000Z'),
        lte: new Date('2020-02-29T00:00:00.000Z'),
      },
    });
  });

  it('sorts by date with a stable ID tie-breaker in either direction', () => {
    expect(buildReadingOrderBy('asc')).toEqual([{ date: 'asc' }, { id: 'asc' }]);
    expect(buildReadingOrderBy('desc')).toEqual([{ date: 'desc' }, { id: 'asc' }]);
  });
});

describe('reading service pagination', () => {
  function makeReportCache() {
    return {
      invalidateUserReports: jest
        .fn<ReportCacheInvalidator['invalidateUserReports']>()
        .mockResolvedValue(),
    };
  }

  function makeRepository(totalRecords: number): jest.Mocked<ReadingRepository> {
    return {
      listByUser: jest.fn(
        async (_id: string, _query: ReadingListQuery, _options: ReadingListOptions) => ({
          readings: [],
          totalRecords,
        }),
      ),
      countByUserAndDate: jest.fn(async () => 0),
      findByUserDateAndSlot: jest.fn(async () => null),
      findByIdForUser: jest.fn(async () => null),
      create: jest.fn(async () => {
        throw new Error('Not used in pagination tests');
      }),
      updateByIdForUser: jest.fn(async () => null),
      deleteByIdForUser: jest.fn(async () => false),
    };
  }

  it('passes the authenticated user and sort settings to the repository', async () => {
    const repository = makeRepository(45);
    const service = new ReadingService(repository, makeReportCache());
    const { query } = readingListQuerySchema.parse({
      query: { page: '2', limit: '10', sortOrder: 'asc' },
    });

    const result = await service.listUserReadings(userId, query);

    expect(repository.listByUser).toHaveBeenCalledWith(userId, query, {
      page: 2,
      limit: 10,
      sortOrder: 'asc',
    });
    expect(result.pagination).toEqual({
      currentPage: 2,
      limit: 10,
      totalRecords: 45,
      totalPages: 5,
      hasNextPage: true,
      hasPreviousPage: true,
    });
  });

  it('reports the final page boundary and handles empty results', async () => {
    const finalPageRepository = makeRepository(21);
    const { query: finalPageQuery } = readingListQuerySchema.parse({
      query: { page: '3', limit: '10' },
    });
    const finalPage = await new ReadingService(
      finalPageRepository,
      makeReportCache(),
    ).listUserReadings(userId, finalPageQuery);
    expect(finalPage.pagination.hasNextPage).toBe(false);
    expect(finalPage.pagination.hasPreviousPage).toBe(true);
    expect(finalPage.pagination.totalPages).toBe(3);

    const { query: emptyQuery } = readingListQuerySchema.parse({
      query: { page: '1', limit: '10' },
    });
    const empty = await new ReadingService(makeRepository(0), makeReportCache()).listUserReadings(
      userId,
      emptyQuery,
    );
    expect(empty.readings).toEqual([]);
    expect(empty.pagination).toMatchObject({
      totalRecords: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    });
  });
});
