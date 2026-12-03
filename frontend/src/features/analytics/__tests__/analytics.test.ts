import { describe, expect, it } from "vitest";
import {
  analyzeTrend,
  getPeriodRange,
  getPreviousPeriodRange,
  shiftPeriodAnchor,
  sortReadingsChronologically,
  summarizeReadingsByDay,
} from "../analytics";
import type { Reading, ReadingReport } from "../../readings/readings.api";

function reading(
  id: string,
  date: string,
  value: number,
  createdAt: string,
): Reading {
  return {
    id,
    date,
    slot: "MORNING",
    value,
    createdAt,
    updatedAt: createdAt,
  };
}

function report(
  totalReadings: number,
  averageValue: number | null,
): ReadingReport {
  return {
    period: "day",
    startDate: "2026-12-03",
    endDate: "2026-12-03",
    summary: {
      totalReadings,
      averageValue,
      minimumValue: averageValue,
      maximumValue: averageValue,
    },
    readings: [],
  };
}

describe("analytics date windows", () => {
  it("uses the selected day, Monday-based week, and complete month-to-date", () => {
    expect(getPeriodRange("day", "2026-12-03", "2026-12-03")).toEqual({
      startDate: "2026-12-03",
      endDate: "2026-12-03",
    });
    expect(getPeriodRange("week", "2026-12-03", "2026-12-03")).toEqual({
      startDate: "2026-11-30",
      endDate: "2026-12-03",
    });
    expect(getPeriodRange("month", "2026-12-03", "2026-12-03")).toEqual({
      startDate: "2026-12-01",
      endDate: "2026-12-03",
    });
  });

  it("calculates prior comparison ranges and period navigation", () => {
    expect(
      getPreviousPeriodRange("custom", {
        startDate: "2026-12-01",
        endDate: "2026-12-03",
      }),
    ).toEqual({ startDate: "2026-11-28", endDate: "2026-11-30" });
    expect(
      getPreviousPeriodRange("month", {
        startDate: "2026-12-01",
        endDate: "2026-12-03",
      }),
    ).toEqual({ startDate: "2026-11-01", endDate: "2026-11-03" });
    expect(shiftPeriodAnchor("day", "2026-12-03", -1)).toBe("2026-12-02");
    expect(shiftPeriodAnchor("week", "2026-12-03", 1)).toBe("2026-12-10");
    expect(shiftPeriodAnchor("month", "2026-12-01", -1)).toBe("2026-11-01");
  });
});

describe("analytics reading summaries", () => {
  it("orders readings by recorded time when multiple readings share a date", () => {
    const later = reading("b", "2026-12-03", 140, "2026-12-03T20:00:00.000Z");
    const earlier = reading("a", "2026-12-03", 110, "2026-12-03T08:00:00.000Z");

    expect(sortReadingsChronologically([later, earlier])).toEqual([
      earlier,
      later,
    ]);
  });

  it("aggregates each day with average, count, minimum, and maximum", () => {
    const summaries = summarizeReadingsByDay([
      reading("c", "2026-12-04", 130, "2026-12-04T20:00:00.000Z"),
      reading("a", "2026-12-03", 110, "2026-12-03T08:00:00.000Z"),
      reading("b", "2026-12-03", 130, "2026-12-03T20:00:00.000Z"),
    ]);

    expect(summaries).toEqual([
      {
        date: "2026-12-03",
        average: 120,
        count: 2,
        minimum: 110,
        maximum: 130,
      },
      {
        date: "2026-12-04",
        average: 130,
        count: 1,
        minimum: 130,
        maximum: 130,
      },
    ]);
  });
});

describe("observed glucose trends", () => {
  it.each([
    [120, "increasing"],
    [80, "decreasing"],
    [100, "stable"],
  ] as const)(
    "classifies an average of %s as %s",
    (currentAverage, direction) => {
      expect(
        analyzeTrend(report(2, currentAverage), report(2, 100))?.direction,
      ).toBe(direction);
    },
  );

  it("does not claim a trend without sufficient observations", () => {
    expect(analyzeTrend(report(1, 120), report(2, 100))).toBeNull();
    expect(analyzeTrend(report(2, 120), null)).toBeNull();
  });
});
