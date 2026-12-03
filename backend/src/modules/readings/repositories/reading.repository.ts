import { Prisma, type GlucoseReading } from '@prisma/client';
import { prisma } from '../../../config/database';
import { ConflictError } from '../../../common/errors/AppError';
import type { ReadingListQuery } from '../dto/reading.validation';
import type { ReadingWriteInput } from '../dto/reading-write.validation';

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
  countByUserAndDate(userId: string, date: Date): Promise<number>;
  findByUserDateAndSlot(
    userId: string,
    date: Date,
    slot: ReadingWriteInput['slot'],
    excludedId?: string,
  ): Promise<GlucoseReading | null>;
  findByIdForUser(id: string, userId: string): Promise<GlucoseReading | null>;
  create(data: ReadingWriteInput & { userId: string }): Promise<GlucoseReading>;
  updateByIdForUser(
    id: string,
    userId: string,
    data: ReadingWriteInput,
  ): Promise<GlucoseReading | null>;
  deleteByIdForUser(id: string, userId: string): Promise<boolean>;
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

  async countByUserAndDate(userId: string, date: Date): Promise<number> {
    return prisma.glucoseReading.count({ where: { userId, date } });
  }

  async findByUserDateAndSlot(
    userId: string,
    date: Date,
    slot: ReadingWriteInput['slot'],
    excludedId?: string,
  ): Promise<GlucoseReading | null> {
    return prisma.glucoseReading.findFirst({
      where: {
        userId,
        date,
        slot,
        ...(excludedId ? { NOT: { id: excludedId } } : {}),
      },
    });
  }

  async findByIdForUser(id: string, userId: string): Promise<GlucoseReading | null> {
    return prisma.glucoseReading.findFirst({ where: { id, userId } });
  }

  async create(data: ReadingWriteInput & { userId: string }): Promise<GlucoseReading> {
    try {
      return await prisma.glucoseReading.create({ data });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictError('A reading for this slot already exists today.', 'DUPLICATE_SLOT');
      }
      throw error;
    }
  }

  async updateByIdForUser(
    id: string,
    userId: string,
    data: ReadingWriteInput,
  ): Promise<GlucoseReading | null> {
    try {
      return await prisma.glucoseReading.update({
        where: { id, userId },
        data,
      });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        return null;
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictError('A reading for this slot already exists today.', 'DUPLICATE_SLOT');
      }
      throw error;
    }
  }

  async deleteByIdForUser(id: string, userId: string): Promise<boolean> {
    const result = await prisma.glucoseReading.deleteMany({
      where: { id, userId },
    });
    return result.count > 0;
  }
}
