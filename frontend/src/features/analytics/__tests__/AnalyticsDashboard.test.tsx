import type { ReactNode } from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AnalyticsDashboard } from "../AnalyticsDashboard";
import type { DateRange } from "../analytics";
import type { Reading, ReadingReport } from "../../readings/readings.api";

const apiMocks = vi.hoisted(() => ({ getReadingReport: vi.fn() }));

vi.mock("../../readings/readings.api", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../readings/readings.api")>();
  return { ...actual, getReadingReport: apiMocks.getReadingReport };
});

vi.mock("recharts", () => ({
  CartesianGrid: () => null,
  Legend: () => null,
  Line: () => null,
  LineChart: ({
    data,
  }: {
    data: Array<{ reading: Reading; value: number }>;
  }) => (
    <div data-testid="chart-data">
      {data.map((point) => (
        <span key={point.reading.id}>
          {point.reading.date} {point.value} mg/dL
        </span>
      ))}
    </div>
  ),
  ResponsiveContainer: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
  Tooltip: () => null,
  XAxis: () => null,
  YAxis: () => null,
}));

const today = new Date().toISOString().slice(0, 10);
const token = "analytics-token";

function makeReading(
  id: string,
  date: string,
  value: number,
  time: string,
): Reading {
  return {
    id,
    date,
    slot: id === "reading-evening" ? "EVENING" : "MORNING",
    value,
    createdAt: `${date}T${time}:00.000Z`,
    updatedAt: `${date}T${time}:00.000Z`,
  };
}

function makeReport(
  period: ReadingReport["period"],
  range: DateRange,
  readings: Reading[] = [],
): ReadingReport {
  const values = readings.map((reading) => reading.value);
  return {
    period,
    ...range,
    summary: {
      totalReadings: readings.length,
      averageValue:
        values.length === 0
          ? null
          : Math.round(
              (values.reduce((sum, value) => sum + value, 0) / values.length) *
                10,
            ) / 10,
      minimumValue: values.length === 0 ? null : Math.min(...values),
      maximumValue: values.length === 0 ? null : Math.max(...values),
    },
    readings,
  };
}

function renderAnalytics() {
  const onLogout = vi.fn();
  const onGoToEntry = vi.fn();
  render(
    <AnalyticsDashboard
      onGoToEntry={onGoToEntry}
      onLogout={onLogout}
      refreshKey={0}
      token={token}
    />,
  );
  return { onLogout, onGoToEntry };
}

beforeEach(() => {
  apiMocks.getReadingReport.mockReset();
  apiMocks.getReadingReport.mockImplementation(
    async (
      _token: string,
      period: ReadingReport["period"],
      range: DateRange,
    ) => {
      const readings =
        range.endDate === today
          ? [
              makeReading("reading-morning", today, 105, "08:00"),
              makeReading("reading-evening", today, 135, "20:00"),
            ]
          : [
              makeReading("previous-morning", range.startDate, 100, "08:00"),
              makeReading("previous-evening", range.endDate, 110, "20:00"),
            ];
      return makeReport(period, range, readings);
    },
  );
});

describe("AnalyticsDashboard", () => {
  it("renders actual daily readings in chronological order with date and time details", async () => {
    renderAnalytics();

    expect(
      await screen.findByRole("heading", { name: "Blood Glucose Analytics" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Glucose trend chart" }),
    ).toBeVisible();
    const readings = await screen.findByRole("list", {
      name: "Individual readings for selected day",
    });
    const morningTime = new Intl.DateTimeFormat(undefined, {
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(`${today}T08:00:00.000Z`));
    const eveningTime = new Intl.DateTimeFormat(undefined, {
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(`${today}T20:00:00.000Z`));
    expect(readings).toHaveTextContent(morningTime);
    expect(readings).toHaveTextContent(eveningTime);
    expect(within(readings).getByText("105 mg/dL")).toBeInTheDocument();
    expect(within(readings).getByText("135 mg/dL")).toBeInTheDocument();
    expect(screen.getByText("Increasing trend")).toBeInTheDocument();
  });

  it("requests full Monday-based weekly and selected monthly ranges", async () => {
    const user = userEvent.setup();
    renderAnalytics();
    await screen.findByRole("img", { name: "Glucose trend chart" });

    await user.click(screen.getByRole("button", { name: "Weekly" }));
    await waitFor(() => {
      expect(
        apiMocks.getReadingReport.mock.calls.some(
          ([, period, range]) =>
            period === "week" &&
            range?.endDate === today &&
            new Date(`${range.startDate}T00:00:00.000Z`).getUTCDay() === 1,
        ),
      ).toBe(true);
    });

    await user.click(screen.getByRole("button", { name: "Monthly" }));
    await waitFor(() => {
      expect(
        apiMocks.getReadingReport.mock.calls.some(
          ([, period, range]) =>
            period === "month" &&
            range?.startDate.endsWith("-01") &&
            range.endDate === today,
        ),
      ).toBe(true);
    });
    expect(
      await screen.findByRole("heading", { name: "Daily breakdown" }),
    ).toBeInTheDocument();
  });

  it("uses custom date ranges for the authenticated report requests", async () => {
    const user = userEvent.setup();
    renderAnalytics();
    await screen.findByRole("img", { name: "Glucose trend chart" });
    await user.click(screen.getByRole("button", { name: "Custom range" }));

    const startDate = screen.getByLabelText("Start date");
    const endDate = screen.getByLabelText("End date");
    fireEvent.change(startDate, { target: { value: "2020-11-01" } });
    fireEvent.change(endDate, { target: { value: "2020-11-15" } });

    await waitFor(() => {
      expect(
        apiMocks.getReadingReport.mock.calls.some(
          ([requestToken, period, range]) =>
            requestToken === token &&
            period === "custom" &&
            range?.startDate === "2020-11-01" &&
            range.endDate === "2020-11-15",
        ),
      ).toBe(true);
    });
  });

  it("rejects custom ranges where the start date follows the end date", async () => {
    const user = userEvent.setup();
    renderAnalytics();
    await screen.findByRole("img", { name: "Glucose trend chart" });
    await user.click(screen.getByRole("button", { name: "Custom range" }));
    await waitFor(() => {
      expect(
        apiMocks.getReadingReport.mock.calls.length,
      ).toBeGreaterThanOrEqual(4);
    });
    const callCount = apiMocks.getReadingReport.mock.calls.length;

    fireEvent.change(screen.getByLabelText("End date"), {
      target: { value: "2020-01-01" },
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The start date must be on or before the end date.",
    );
    expect(apiMocks.getReadingReport).toHaveBeenCalledTimes(callCount);
  });

  it("navigates to the previous day and disables navigation into the future", async () => {
    const user = userEvent.setup();
    renderAnalytics();
    await screen.findByRole("img", { name: "Glucose trend chart" });

    expect(screen.getByRole("button", { name: "Next period" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Previous period" }));

    const previousDate = new Date(`${today}T00:00:00.000Z`);
    previousDate.setUTCDate(previousDate.getUTCDate() - 1);
    const previousDateString = previousDate.toISOString().slice(0, 10);
    await waitFor(() => {
      expect(
        apiMocks.getReadingReport.mock.calls.some(
          ([, period, range]) =>
            period === "day" &&
            range?.startDate === previousDateString &&
            range.endDate === previousDateString,
        ),
      ).toBe(true);
    });
  });

  it("shows a useful empty state and links to reading entry", async () => {
    apiMocks.getReadingReport.mockImplementation(
      async (
        _token: string,
        period: ReadingReport["period"],
        range: DateRange,
      ) => makeReport(period, range),
    );
    const user = userEvent.setup();
    const { onGoToEntry } = renderAnalytics();

    expect(
      await screen.findByText("No readings were recorded in this period."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Record a reading" }));
    expect(onGoToEntry).toHaveBeenCalledOnce();
  });

  it("shows loading and API error states", async () => {
    apiMocks.getReadingReport.mockImplementation(() => new Promise(() => {}));
    renderAnalytics();

    expect(
      screen.getByRole("status", { name: "Loading glucose analytics" }),
    ).toBeInTheDocument();
    apiMocks.getReadingReport.mockRejectedValue(
      new Error("Analytics service unavailable"),
    );
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Weekly" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Analytics service unavailable",
    );
  });
});
