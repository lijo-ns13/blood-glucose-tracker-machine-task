import type { ReadingReportDto } from '../dto/report.dto';
import type { ReportPeriod } from '../dto/report.validation';
import { toReadingDto } from '../mappers/report.mapper';
import type { ReportRepository, ReportWindow } from '../repositories/report.repository';

function toUtcDate(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function getReportWindow(period: ReportPeriod, now: Date): ReportWindow {
  const endDate = toUtcDate(now);
  let startDate = new Date(endDate);

  if (period === 'week') {
    startDate.setUTCDate(startDate.getUTCDate() - 6);
  } else if (period === 'year') {
    startDate = new Date(Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth() - 11, 1));
  }

  return { startDate, endDate };
}

export class ReportService {
  constructor(
    private readonly repository: ReportRepository,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async getUserReport(userId: string, period: ReportPeriod): Promise<ReadingReportDto> {
    const window = getReportWindow(period, this.clock());
    const result = await this.repository.getUserReadingsForWindow(userId, window);

    return {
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
  }
}
