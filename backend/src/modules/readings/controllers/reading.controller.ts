import type { Request, Response } from 'express';
import { UnauthorizedError, ValidationError } from '../../../common/errors/AppError';
import type { ReadingWriteInput } from '../dto/reading-write.validation';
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

  async create(request: Request, response: Response): Promise<void> {
    if (!request.authenticatedUserId) {
      throw new UnauthorizedError('Authentication token is required');
    }

    const reading = await this.service.createTodayReading(
      request.authenticatedUserId,
      request.body as ReadingWriteInput,
    );

    response.status(201).json({
      success: true,
      message: 'Glucose reading created successfully',
      data: { reading: toReadingDto(reading) },
    });
  }

  async update(request: Request, response: Response): Promise<void> {
    if (!request.authenticatedUserId) {
      throw new UnauthorizedError('Authentication token is required');
    }

    const readingId = request.params.id;
    if (typeof readingId !== 'string') {
      throw new ValidationError('Reading ID must be a valid UUID.');
    }

    const reading = await this.service.updateTodayReading(
      request.authenticatedUserId,
      readingId,
      request.body as ReadingWriteInput,
    );

    response.status(200).json({
      success: true,
      message: 'Glucose reading updated successfully',
      data: { reading: toReadingDto(reading) },
    });
  }

  async delete(request: Request, response: Response): Promise<void> {
    if (!request.authenticatedUserId) {
      throw new UnauthorizedError('Authentication token is required');
    }

    const readingId = request.params.id;
    if (typeof readingId !== 'string') {
      throw new ValidationError('Reading ID must be a valid UUID.');
    }

    const reading = await this.service.deleteTodayReading(request.authenticatedUserId, readingId);

    response.status(200).json({
      success: true,
      message: 'Glucose reading deleted successfully',
      data: { reading: toReadingDto(reading) },
    });
  }
}
