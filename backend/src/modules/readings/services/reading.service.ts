import type { GlucoseReading } from '@prisma/client';
import type { ReadingPaginationDto } from '../dto/reading.dto';
import type { ReadingListQuery } from '../dto/reading.validation';
import type { ReadingRepository } from '../repositories/reading.repository';

export class ReadingService {
  constructor(private readonly repository: ReadingRepository) {}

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
}
