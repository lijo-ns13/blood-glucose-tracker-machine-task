import { Prisma, type GlucoseReading } from '@prisma/client';
import { prisma } from '../../../config/database';
import type { ReadingListQuery } from '../dto/reading.validation';

type ReadingWhereInput = Prisma.GlucoseReadingWhereInput;

export interface ReadingListOptions {
  page: number;
  limit: number;
  sortOrder: 'asc' | 'desc';
}

export interface ReadingRepository {
  listByUser(
    userId: string,
    query: ReadingListQuery,
    options: ReadingListOptions,
  ): Promise<{ readings: GlucoseReading[]; totalRecords: number }>;
}

export function buildReadingOrderBy(
  sortOrder: ReadingListOptions['sortOrder'],
): Prisma.GlucoseReadingOrderByWithRelationInput[] {
  return [{ date: sortOrder }, { id: 'asc' }];
}

export function buildReadingWhere(userId: string, query: ReadingListQuery): ReadingWhereInput {
  const where: ReadingWhereInput = { userId };

  if (query.date) {
    where.date = query.date;
  } else if (query.startDate && query.endDate) {
    where.date = {
      gte: query.startDate,
      lte: query.endDate,
    };
  } else if (query.month !== undefined && query.year !== undefined) {
    where.date = {
      gte: new Date(Date.UTC(query.year, query.month - 1, 1)),
      lte: new Date(Date.UTC(query.year, query.month, 0)),
    };
  }

  if (query.slot) {
    where.slot = query.slot;
  }

  return where;
}

export class PrismaReadingRepository implements ReadingRepository {
  async listByUser(
    userId: string,
    query: ReadingListQuery,
    options: ReadingListOptions,
  ): Promise<{ readings: GlucoseReading[]; totalRecords: number }> {
    const where = buildReadingWhere(userId, query);
    const skip = (options.page - 1) * options.limit;

    const [readings, totalRecords] = await prisma.$transaction(
      [
        prisma.glucoseReading.findMany({
          where,
          skip,
          take: options.limit,
          orderBy: buildReadingOrderBy(options.sortOrder),
        }),
        prisma.glucoseReading.count({ where }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    return { readings, totalRecords };
  }
}
