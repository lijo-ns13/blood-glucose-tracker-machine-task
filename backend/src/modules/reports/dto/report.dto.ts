import type { ReadingDto } from '../../readings/dto/reading.dto';
import type { ReportPeriod } from './report.validation';

export interface ReadingReportDto {
  period: ReportPeriod;
  startDate: string;
  endDate: string;
  summary: {
    totalReadings: number;
    averageValue: number | null;
    minimumValue: number | null;
    maximumValue: number | null;
  };
  readings: ReadingDto[];
}
