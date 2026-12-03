import type { Request, Response } from 'express';
import { UnauthorizedError } from '../../../common/errors/AppError';
import type { ReadingListQuery } from '../dto/reading.validation';
import { toReadingDto } from '../mappers/reading.mapper';
import type { ReadingService } from '../services/reading.service';

export class ReadingController {
  constructor(private readonly service: ReadingService) {}

  async list(request: Request, response: Response): Promise<void> {
    if (!request.authenticatedUserId) {
      throw new UnauthorizedError('Authentication token is required');
    }

    const query = request.validatedQuery as ReadingListQuery;
    const result = await this.service.listUserReadings(request.authenticatedUserId, query);

    response.status(200).json({
      success: true,
      message: 'Glucose readings retrieved successfully',
      data: {
        readings: result.readings.map(toReadingDto),
        pagination: result.pagination,
      },
    });
  }
}
