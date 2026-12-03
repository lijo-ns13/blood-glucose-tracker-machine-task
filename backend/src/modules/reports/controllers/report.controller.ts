import type { Request, Response } from 'express';
import { UnauthorizedError } from '../../../common/errors/AppError';
import type { ReportQuery } from '../dto/report.validation';
import type { ReportService } from '../services/report.service';

export class ReportController {
  constructor(private readonly service: ReportService) {}

  async getReport(request: Request, response: Response): Promise<void> {
    if (!request.authenticatedUserId) {
      throw new UnauthorizedError('Authentication token is required');
    }

    const query = request.validatedQuery as ReportQuery;
    const window =
      query.startDate && query.endDate
        ? { startDate: query.startDate, endDate: query.endDate }
        : undefined;
    const report = await this.service.getUserReport(
      request.authenticatedUserId,
      query.period,
      window,
    );

    response.status(200).json({
      success: true,
      message: 'Glucose report retrieved successfully',
      data: { report },
    });
  }
}
