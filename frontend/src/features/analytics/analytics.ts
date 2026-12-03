import type { Reading, ReadingReport } from "../readings/readings.api";

export type AnalyticsPeriod = "day" | "week" | "month" | "custom";
export interface DateRange {
  startDate: string;
  endDate: string;
}

export interface DailySummary {
  date: string;
  average: number;
  count: number;
  minimum: number;
  maximum: number;
}

export interface TrendAnalysis {
  direction: "increasing" | "decreasing" | "stable";
  difference: number;
  percentageChange: number;
}

function parseDate(date: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function formatDate(date: Date): string {
  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

function addDays(date: string, days: number): string {
  const result = parseDate(date);
  result.setUTCDate(result.getUTCDate() + days);
  return formatDate(result);
}

function daysBetween(startDate: string, endDate: string): number {
  return (
    (parseDate(endDate).getTime() - parseDate(startDate).getTime()) / 86_400_000
  );
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function getCurrentDateValue(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function formatCalendarDate(
  date: string,
  options?: Intl.DateTimeFormatOptions,
): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    ...options,
  }).format(new Date(year, month - 1, day));
}

export function getPeriodRange(
  period: Exclude<AnalyticsPeriod, "custom">,
  anchorDate: string,
  today: string,
): DateRange {
  if (period === "day") {
    return { startDate: anchorDate, endDate: anchorDate };
  }

  const anchor = parseDate(anchorDate);
  if (period === "week") {
    const daysSinceMonday = (anchor.getUTCDay() + 6) % 7;
    const startDate = addDays(anchorDate, -daysSinceMonday);
    return {
      startDate,
      endDate: addDays(startDate, 6) > today ? today : addDays(startDate, 6),
    };
  }

  const startDate = formatDate(
    new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1)),
  );
  const lastDay = daysInMonth(
    anchor.getUTCFullYear(),
    anchor.getUTCMonth() + 1,
  );
  const monthEnd = formatDate(
    new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), lastDay)),
  );
  return { startDate, endDate: monthEnd > today ? today : monthEnd };
}

export function getPreviousPeriodRange(
  period: AnalyticsPeriod,
  currentRange: DateRange,
): DateRange {
  if (period === "day") {
    const previousDate = addDays(currentRange.startDate, -1);
    return { startDate: previousDate, endDate: previousDate };
  }

  if (period === "week") {
    return {
      startDate: addDays(currentRange.startDate, -7),
      endDate: addDays(currentRange.endDate, -7),
    };
  }

  if (period === "month") {
    const currentStart = parseDate(currentRange.startDate);
    const previousStart = new Date(
      Date.UTC(
        currentStart.getUTCFullYear(),
        currentStart.getUTCMonth() - 1,
        1,
      ),
    );
    const elapsedDays =
      daysBetween(currentRange.startDate, currentRange.endDate) + 1;
    const previousEndDay = Math.min(
      elapsedDays,
      daysInMonth(
        previousStart.getUTCFullYear(),
        previousStart.getUTCMonth() + 1,
      ),
    );
    return {
      startDate: formatDate(previousStart),
      endDate: formatDate(
        new Date(
          Date.UTC(
            previousStart.getUTCFullYear(),
            previousStart.getUTCMonth(),
            previousEndDay,
          ),
        ),
      ),
    };
  }

  const duration = daysBetween(currentRange.startDate, currentRange.endDate);
  const endDate = addDays(currentRange.startDate, -1);
  return { startDate: addDays(endDate, -duration), endDate };
}

export function shiftPeriodAnchor(
  period: Exclude<AnalyticsPeriod, "custom">,
  anchorDate: string,
  direction: number,
): string {
  if (period === "day") {
    return addDays(anchorDate, direction);
  }
  if (period === "week") {
    return addDays(anchorDate, direction * 7);
  }

  const anchor = parseDate(anchorDate);
  return formatDate(
    new Date(
      Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + direction, 1),
    ),
  );
}

export function sortReadingsChronologically(readings: Reading[]): Reading[] {
  return [...readings].sort((first, second) => {
    const timestampDifference =
      new Date(first.createdAt).getTime() -
      new Date(second.createdAt).getTime();
    if (timestampDifference !== 0) {
      return timestampDifference;
    }
    return first.id.localeCompare(second.id);
  });
}

export function summarizeReadingsByDay(readings: Reading[]): DailySummary[] {
  const groups = new Map<string, number[]>();
  for (const reading of readings) {
    const values = groups.get(reading.date) ?? [];
    values.push(reading.value);
    groups.set(reading.date, values);
  }

  return [...groups.entries()]
    .sort(([firstDate], [secondDate]) => firstDate.localeCompare(secondDate))
    .map(([date, values]) => ({
      date,
      average:
        Math.round(
          (values.reduce((sum, value) => sum + value, 0) / values.length) * 10,
        ) / 10,
      count: values.length,
      minimum: Math.min(...values),
      maximum: Math.max(...values),
    }));
}

export function analyzeTrend(
  current: ReadingReport,
  previous: ReadingReport | null,
): TrendAnalysis | null {
  if (
    !previous ||
    current.summary.totalReadings < 2 ||
    previous.summary.totalReadings < 2 ||
    current.summary.averageValue === null ||
    previous.summary.averageValue === null
  ) {
    return null;
  }

  const difference =
    current.summary.averageValue - previous.summary.averageValue;
  return {
    direction:
      difference > 0 ? "increasing" : difference < 0 ? "decreasing" : "stable",
    difference: Math.round(difference * 10) / 10,
    percentageChange:
      Math.round((difference / previous.summary.averageValue) * 1000) / 10,
  };
}
