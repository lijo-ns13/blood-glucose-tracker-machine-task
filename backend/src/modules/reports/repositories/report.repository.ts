import { Prisma, type GlucoseReading } from '@prisma/client';
import { prisma } from '../../../config/database';

export interface ReportWindow {
  startDate: Date;
  endDate: Date;
}

export interface ReportResult {
  readings: GlucoseReading[];
  totalReadings: number;
  averageValue: number | null;
  minimumValue: number | null;
  maximumValue: number | null;
}

export interface ReportRepository {
  getUserReadingsForWindow(userId: string, window: ReportWindow): Promise<ReportResult>;
}

export class PrismaReportRepository implements ReportRepository {
  async getUserReadingsForWindow(userId: string, window: ReportWindow): Promise<ReportResult> {
    const where = {
      userId,
      date: { gte: window.startDate, lte: window.endDate },
    };

    const [readings, aggregate] = await prisma.$transaction(
      [
        prisma.glucoseReading.findMany({
          where,
          orderBy: [{ date: 'asc' }, { slot: 'asc' }, { id: 'asc' }],
        }),
        prisma.glucoseReading.aggregate({
          where,
          _count: { _all: true },
          _avg: { value: true },
          _min: { value: true },
          _max: { value: true },
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    return {
      readings,
      totalReadings: aggregate._count._all,
      averageValue:
        aggregate._avg.value === null ? null : Math.round(aggregate._avg.value * 10) / 10,
      minimumValue: aggregate._min.value,
      maximumValue: aggregate._max.value,
    };
  }
}
