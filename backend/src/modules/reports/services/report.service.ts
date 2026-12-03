import type { ReadingReportDto } from '../dto/report.dto';
import type { ReportPeriod } from '../dto/report.validation';
import { toReadingDto } from '../mappers/report.mapper';
import type { ReportRepository, ReportWindow } from '../repositories/report.repository';
import type { ReportCachePort } from './report-cache.service';
import { ValidationError } from '../../../common/errors/AppError';

function toUtcDate(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function getReportWindow(period: Exclude<ReportPeriod, 'custom'>, now: Date): ReportWindow {
  const endDate = toUtcDate(now);
  let startDate = new Date(endDate);

  if (period === 'week') {
    startDate.setUTCDate(startDate.getUTCDate() - 6);
  } else if (period === 'month') {
    startDate = new Date(Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth(), 1));
  } else if (period === 'year') {
    startDate = new Date(Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth() - 11, 1));
  }

  return { startDate, endDate };
}

export class ReportService {
  constructor(
    private readonly repository: ReportRepository,
    private readonly cache: ReportCachePort,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async getUserReport(
    userId: string,
    period: ReportPeriod,
    selectedWindow?: ReportWindow,
  ): Promise<ReadingReportDto> {
    let window = selectedWindow;
    if (!window) {
      if (period === 'custom') {
        throw new ValidationError('Custom reports require startDate and endDate.');
      }
      window = getReportWindow(period, this.clock());
    }
    const generation = await this.cache.getGeneration(userId);

    if (generation !== null) {
      const cachedReport = await this.cache.getReport(userId, generation, period, window);
      if (cachedReport) {
        return cachedReport;
      }
    }

    const result = await this.repository.getUserReadingsForWindow(userId, window);

    const report: ReadingReportDto = {
      period,
      startDate: window.startDate.toISOString().slice(0, 10),
      endDate: window.endDate.toISOString().slice(0, 10),
      summary: {
        totalReadings: result.totalReadings,
        averageValue: result.averageValue,
        minimumValue: result.minimumValue,
        maximumValue: result.maximumValue,
      },
      readings: result.readings.map(toReadingDto),
    };

    if (generation !== null) {
      await this.cache.setReport(userId, generation, period, window, report);
    }

    return report;
  }
}
