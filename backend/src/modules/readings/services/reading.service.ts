import type { GlucoseReading } from '@prisma/client';
import { ConflictError, ForbiddenError, NotFoundError } from '../../../common/errors/AppError';
import type { ReadingPaginationDto } from '../dto/reading.dto';
import type { ReadingListQuery } from '../dto/reading.validation';
import type { ReadingWriteInput } from '../dto/reading-write.validation';
import type { ReadingRepository } from '../repositories/reading.repository';
import type { ReportCacheInvalidator } from '../../reports/services/report-cache.service';
import { getDateInTimezone } from '../../../config/timezone';

export class ReadingService {
  constructor(
    private readonly repository: ReadingRepository,
    private readonly reportCache: ReportCacheInvalidator,
  ) {}

  async createTodayReading(userId: string, input: ReadingWriteInput): Promise<GlucoseReading> {
    this.assertToday(input.date);

    const readingCount = await this.repository.countByUserAndDate(userId, input.date);
    if (readingCount >= 4) {
      throw new ConflictError(
        'A maximum of four readings can be recorded per day.',
        'MAX_READINGS_PER_DAY',
      );
    }

    const duplicate = await this.repository.findByUserDateAndSlot(userId, input.date, input.slot);
    if (duplicate) {
      throw new ConflictError('A reading for this slot already exists today.', 'DUPLICATE_SLOT');
    }

    const reading = await this.repository.create({ ...input, userId });
    await this.reportCache.invalidateUserReports(userId);
    return reading;
  }

  async updateTodayReading(
    userId: string,
    readingId: string,
    input: ReadingWriteInput,
  ): Promise<GlucoseReading> {
    const existing = await this.repository.findByIdForUser(readingId, userId);
    if (!existing) {
      throw new NotFoundError('Reading not found');
    }

    this.assertToday(existing.date);
    this.assertToday(input.date);

    const duplicate = await this.repository.findByUserDateAndSlot(
      userId,
      input.date,
      input.slot,
      readingId,
    );
    if (duplicate) {
      throw new ConflictError('A reading for this slot already exists today.', 'DUPLICATE_SLOT');
    }

    const updated = await this.repository.updateByIdForUser(readingId, userId, input);
    if (!updated) {
      throw new NotFoundError('Reading not found');
    }
    await this.reportCache.invalidateUserReports(userId);
    return updated;
  }

  async deleteTodayReading(userId: string, readingId: string): Promise<GlucoseReading> {
    const existing = await this.repository.findByIdForUser(readingId, userId);
    if (!existing) {
      throw new NotFoundError('Reading not found');
    }

    this.assertToday(existing.date);

    const deleted = await this.repository.deleteByIdForUser(readingId, userId);
    if (!deleted) {
      throw new NotFoundError('Reading not found');
    }

    await this.reportCache.invalidateUserReports(userId);
    return existing;
  }

  async listUserReadings(
    userId: string,
    query: ReadingListQuery,
  ): Promise<{
    readings: GlucoseReading[];
    pagination: ReadingPaginationDto;
  }> {
    const { readings, totalRecords } = await this.repository.listByUser(userId, query, {
      page: query.page,
      limit: query.limit,
      sortOrder: query.sortOrder,
    });
    const totalPages = Math.ceil(totalRecords / query.limit);

    return {
      readings,
      pagination: {
        currentPage: query.page,
        limit: query.limit,
        totalRecords,
        totalPages,
        hasNextPage: query.page < totalPages,
        hasPreviousPage: query.page > 1 && totalRecords > 0,
      },
    };
  }

  private assertToday(date: Date): void {
    if (date.toISOString().slice(0, 10) !== getDateInTimezone(new Date())) {
      throw new ForbiddenError("Only today's readings can be created or edited.");
    }
  }
}
