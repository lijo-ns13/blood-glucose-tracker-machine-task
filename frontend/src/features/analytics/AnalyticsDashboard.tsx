import { useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ApiRequestError } from "../../api/client";
import {
  analyzeTrend,
  formatCalendarDate,
  getCurrentDateValue,
  getPeriodRange,
  getPreviousPeriodRange,
  shiftPeriodAnchor,
  sortReadingsChronologically,
  summarizeReadingsByDay,
  type AnalyticsPeriod,
  type DateRange,
} from "./analytics";
import { getReadingReport } from "../readings/readings.api";
import type { Reading, ReadingReport } from "../readings/readings.api";

const MIN_ANALYTICS_DATE = "1900-01-01";
const periodLabels: Record<AnalyticsPeriod, string> = {
  day: "Daily",
  week: "Weekly",
  month: "Monthly",
  custom: "Custom range",
};

interface AnalyticsDashboardProps {
  token: string;
  refreshKey: number;
  onLogout: () => void;
  onGoToEntry: () => void;
}

interface AnalyticsLoadResult {
  requestKey: string;
  report?: ReadingReport;
  previousReport?: ReadingReport | null;
  error?: string;
}

interface ChartPoint {
  timestamp: number;
  value: number;
  reading: Reading;
}

function isChartPoint(value: unknown): value is ChartPoint {
  if (typeof value !== "object" || value === null || !("reading" in value)) {
    return false;
  }
  const reading = value.reading;
  return (
    typeof reading === "object" &&
    reading !== null &&
    "id" in reading &&
    "date" in reading &&
    "createdAt" in reading &&
    "slot" in reading &&
    "value" in reading &&
    typeof reading.id === "string" &&
    typeof reading.date === "string" &&
    typeof reading.createdAt === "string" &&
    typeof reading.slot === "string" &&
    typeof reading.value === "number"
  );
}

function formatReadingTime(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatAxisDate(timestamp: number, period: AnalyticsPeriod): string {
  const date = new Date(timestamp);
  if (period === "day") {
    return new Intl.DateTimeFormat(undefined, {
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
  }
  if (period === "week") {
    return new Intl.DateTimeFormat(undefined, {
      weekday: "short",
      day: "numeric",
    }).format(date);
  }
  if (period === "month") {
    return new Intl.DateTimeFormat(undefined, { day: "numeric" }).format(date);
  }
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(date);
}

function getRangeError(
  period: AnalyticsPeriod,
  range: DateRange | null,
  today: string,
): string {
  if (range && range.startDate < MIN_ANALYTICS_DATE) {
    return "Choose a date on or after January 1, 1900.";
  }
  if (range && (range.startDate > today || range.endDate > today)) {
    return "Dates in the future are not available.";
  }
  if (period !== "custom") {
    return "";
  }
  if (!range?.startDate || !range.endDate) {
    return "Choose both a start date and an end date.";
  }
  if (range.endDate > today) {
    return "The end date cannot be in the future.";
  }
  if (range.startDate > range.endDate) {
    return "The start date must be on or before the end date.";
  }
  return "";
}

function getPeriodCaption(period: AnalyticsPeriod, range: DateRange): string {
  if (period === "day") {
    return formatCalendarDate(range.startDate);
  }
  if (period === "month") {
    return formatCalendarDate(range.startDate, { day: undefined });
  }
  return `${formatCalendarDate(range.startDate)} – ${formatCalendarDate(range.endDate)}`;
}

export function AnalyticsDashboard({
  token,
  refreshKey,
  onLogout,
  onGoToEntry,
}: AnalyticsDashboardProps) {
  const today = getCurrentDateValue();
  const [period, setPeriod] = useState<AnalyticsPeriod>("day");
  const [anchorDate, setAnchorDate] = useState(today);
  const [customStartDate, setCustomStartDate] = useState(
    shiftPeriodAnchor("day", today, -6),
  );
  const [customEndDate, setCustomEndDate] = useState(today);
  const [retryKey, setRetryKey] = useState(0);
  const [loadResult, setLoadResult] = useState<AnalyticsLoadResult | null>(
    null,
  );

  const range = useMemo(
    () =>
      period === "custom"
        ? { startDate: customStartDate, endDate: customEndDate }
        : getPeriodRange(period, anchorDate, today),
    [anchorDate, customEndDate, customStartDate, period, today],
  );
  const rangeError = getRangeError(period, range, today);
  const previousRange = useMemo(
    () => (range && !rangeError ? getPreviousPeriodRange(period, range) : null),
    [period, range, rangeError],
  );
  const comparisonAllowed =
    previousRange !== null && previousRange.startDate >= MIN_ANALYTICS_DATE;
  const requestKey = [
    token,
    period,
    range?.startDate,
    range?.endDate,
    refreshKey,
    retryKey,
  ].join(":");

  useEffect(() => {
    if (!range || rangeError) {
      return;
    }

    let active = true;
    const previousRequest =
      comparisonAllowed && previousRange
        ? getReadingReport(token, period, previousRange)
        : Promise.resolve(null);

    Promise.all([getReadingReport(token, period, range), previousRequest])
      .then(([report, previousReport]) => {
        if (active) {
          setLoadResult({ requestKey, report, previousReport });
        }
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }
        if (error instanceof ApiRequestError && error.status === 401) {
          onLogout();
          return;
        }
        setLoadResult({
          requestKey,
          error:
            error instanceof Error
              ? error.message
              : "We could not load glucose analytics. Please try again.",
        });
      });

    return () => {
      active = false;
    };
  }, [
    comparisonAllowed,
    onLogout,
    period,
    previousRange,
    range,
    rangeError,
    refreshKey,
    requestKey,
    retryKey,
    token,
  ]);

  const resultForRequest =
    loadResult?.requestKey === requestKey ? loadResult : null;
  const loading = !rangeError && !resultForRequest;
  const report = loading ? undefined : resultForRequest?.report;
  const loadError = loading ? "" : (resultForRequest?.error ?? "");
  const sortedReadings = useMemo(
    () => sortReadingsChronologically(report?.readings ?? []),
    [report?.readings],
  );
  const chartData = useMemo(
    () =>
      sortedReadings.map((reading) => ({
        timestamp: new Date(reading.createdAt).getTime(),
        value: reading.value,
        reading,
      })),
    [sortedReadings],
  );
  const dailySummaries = useMemo(
    () => summarizeReadingsByDay(sortedReadings),
    [sortedReadings],
  );
  const trend = report
    ? analyzeTrend(report, loadResult?.previousReport ?? null)
    : null;

  function navigatePeriod(direction: -1 | 1) {
    if (period === "custom") {
      return;
    }
    setAnchorDate(shiftPeriodAnchor(period, anchorDate, direction));
  }

  const nextRange =
    period !== "custom"
      ? getPeriodRange(period, shiftPeriodAnchor(period, anchorDate, 1), today)
      : null;
  const nextDisabled = nextRange
    ? nextRange.startDate > today || nextRange.endDate > today
    : true;
  const previousDisabled =
    period !== "custom" && range
      ? getPreviousPeriodRange(period, range).startDate < MIN_ANALYTICS_DATE
      : true;

  return (
    <section
      aria-labelledby="analytics-heading"
      className="panel analytics-panel"
    >
      <div className="analytics-header">
        <div>
          <p className="eyebrow">Patterns, not diagnoses</p>
          <h2 id="analytics-heading">Blood Glucose Analytics</h2>
        </div>
        <div
          aria-label="Analytics period"
          className="analytics-periods"
          role="group"
        >
          {(Object.keys(periodLabels) as AnalyticsPeriod[]).map((value) => (
            <button
              aria-pressed={period === value}
              className="period-button"
              key={value}
              onClick={() => setPeriod(value)}
              type="button"
            >
              {periodLabels[value]}
            </button>
          ))}
        </div>
      </div>

      <div className="analytics-controls">
        {period === "custom" ? (
          <div className="date-range-controls">
            <label>
              <span>Start date</span>
              <input
                max={today}
                min={MIN_ANALYTICS_DATE}
                onChange={(event) =>
                  setCustomStartDate(event.currentTarget.value)
                }
                type="date"
                value={customStartDate}
              />
            </label>
            <label>
              <span>End date</span>
              <input
                max={today}
                min={MIN_ANALYTICS_DATE}
                onChange={(event) =>
                  setCustomEndDate(event.currentTarget.value)
                }
                type="date"
                value={customEndDate}
              />
            </label>
          </div>
        ) : (
          <>
            <label className="analytics-date-control">
              <span>
                {period === "month" ? "Choose a month" : "Choose a date"}
              </span>
              <input
                max={period === "month" ? today.slice(0, 7) : today}
                min={MIN_ANALYTICS_DATE}
                onChange={(event) =>
                  setAnchorDate(
                    period === "month"
                      ? `${event.currentTarget.value}-01`
                      : event.currentTarget.value,
                  )
                }
                type={period === "month" ? "month" : "date"}
                value={period === "month" ? anchorDate.slice(0, 7) : anchorDate}
              />
            </label>
            <nav
              aria-label={`${periodLabels[period]} navigation`}
              className="period-navigation"
            >
              <button
                aria-label="Previous period"
                className="secondary-button"
                disabled={previousDisabled}
                onClick={() => navigatePeriod(-1)}
                type="button"
              >
                ←
              </button>
              <span>{range ? getPeriodCaption(period, range) : ""}</span>
              <button
                aria-label="Next period"
                className="secondary-button"
                disabled={nextDisabled}
                onClick={() => navigatePeriod(1)}
                type="button"
              >
                →
              </button>
            </nav>
          </>
        )}
      </div>

      {rangeError && (
        <p className="notice notice-error" role="alert">
          {rangeError}
        </p>
      )}

      {loading && (
        <div
          aria-label="Loading glucose analytics"
          className="analytics-skeleton"
          role="status"
        >
          <span />
          <span />
          <span />
        </div>
      )}

      {loadError && (
        <div className="notice notice-error" role="alert">
          {loadError}
          <button
            className="text-button"
            onClick={() => setRetryKey((current) => current + 1)}
            type="button"
          >
            Retry
          </button>
        </div>
      )}

      {report && !loadError && (
        <>
          <p className="report-range">
            {formatCalendarDate(report.startDate)} –{" "}
            {formatCalendarDate(report.endDate)}
          </p>
          <div className="summary-grid analytics-summary">
            <div>
              <span>Readings</span>
              <strong>{report.summary.totalReadings}</strong>
            </div>
            <div>
              <span>Period average</span>
              <strong>
                {report.summary.averageValue === null
                  ? "—"
                  : `${report.summary.averageValue} mg/dL`}
              </strong>
            </div>
            <div>
              <span>Lowest</span>
              <strong>
                {report.summary.minimumValue === null
                  ? "—"
                  : `${report.summary.minimumValue} mg/dL`}
              </strong>
            </div>
            <div>
              <span>Highest</span>
              <strong>
                {report.summary.maximumValue === null
                  ? "—"
                  : `${report.summary.maximumValue} mg/dL`}
              </strong>
            </div>
          </div>

          <section aria-label="Observed trend" className="trend-summary">
            {trend ? (
              <>
                <span
                  aria-hidden="true"
                  className={`trend-arrow trend-${trend.direction}`}
                >
                  {trend.direction === "increasing"
                    ? "↑"
                    : trend.direction === "decreasing"
                      ? "↓"
                      : "→"}
                </span>
                <div>
                  <strong>
                    {trend.direction[0].toUpperCase() +
                      trend.direction.slice(1)}{" "}
                    trend
                  </strong>
                  <p>
                    {trend.direction === "stable"
                      ? "The average was unchanged from the previous period."
                      : `Average ${trend.direction} by ${Math.abs(trend.difference)} mg/dL (${Math.abs(trend.percentageChange)}%) from the previous period.`}
                  </p>
                </div>
              </>
            ) : (
              <p>
                Not enough readings in both periods to compare averages. Add at
                least two readings to each period for an observed trend.
              </p>
            )}
            <small>
              Descriptive comparison only; not a medical interpretation.
            </small>
          </section>

          {chartData.length === 0 ? (
            <div className="empty-state analytics-empty">
              <p>No readings were recorded in this period.</p>
              <button
                className="secondary-button"
                onClick={onGoToEntry}
                type="button"
              >
                Record a reading
              </button>
            </div>
          ) : (
            <>
              <div
                aria-label="Glucose trend chart"
                className="analytics-chart"
                role="img"
              >
                <ResponsiveContainer height="100%" width="100%">
                  <LineChart
                    data={chartData}
                    margin={{ top: 12, right: 20, bottom: 12, left: 12 }}
                  >
                    <CartesianGrid stroke="#e5ece6" strokeDasharray="3 3" />
                    <XAxis
                      dataKey="timestamp"
                      domain={["dataMin", "dataMax"]}
                      height={56}
                      interval="preserveStartEnd"
                      label={{
                        value: period === "day" ? "Time" : "Date",
                        position: "insideBottom",
                        offset: -6,
                        fill: "#52635a",
                      }}
                      tickFormatter={(value: number) =>
                        formatAxisDate(value, period)
                      }
                      tick={{ fill: "#66756e", fontSize: 12 }}
                      type="number"
                    />
                    <YAxis
                      domain={["auto", "auto"]}
                      label={{
                        value: "Glucose (mg/dL)",
                        angle: -90,
                        position: "insideLeft",
                        fill: "#52635a",
                      }}
                      tick={{ fill: "#66756e", fontSize: 12 }}
                      width={64}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        const point = payload?.[0]?.payload;
                        if (!active || !isChartPoint(point)) {
                          return null;
                        }
                        return (
                          <div className="chart-tooltip">
                            <strong>{point.reading.value} mg/dL</strong>
                            <span>
                              {formatCalendarDate(point.reading.date)}
                            </span>
                            <span>
                              {formatReadingTime(point.reading.createdAt)}
                            </span>
                            <span>
                              {point.reading.slot.replaceAll("_", " ")}
                            </span>
                          </div>
                        );
                      }}
                    />
                    <Legend />
                    <Line
                      activeDot={{ r: 6 }}
                      dataKey="value"
                      dot={{ r: 4, strokeWidth: 2 }}
                      isAnimationActive={false}
                      name="Glucose reading (mg/dL)"
                      stroke="#28664f"
                      strokeWidth={2.5}
                      type="linear"
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <p className="chart-caption">
                Reading times are shown in your browser’s local timezone.
                Calendar dates follow the stored reading date.
              </p>
            </>
          )}

          {period === "day" && sortedReadings.length > 0 && (
            <ul
              aria-label="Individual readings for selected day"
              className="daily-reading-list"
            >
              {sortedReadings.map((reading) => (
                <li key={reading.id}>
                  <span>{formatReadingTime(reading.createdAt)}</span>
                  <span>{reading.slot.replaceAll("_", " ")}</span>
                  <strong>{reading.value} mg/dL</strong>
                </li>
              ))}
            </ul>
          )}

          {period !== "day" && dailySummaries.length > 0 && (
            <section
              aria-labelledby="daily-breakdown-heading"
              className="daily-breakdown"
            >
              <h3 id="daily-breakdown-heading">Daily breakdown</h3>
              <div className="daily-breakdown-scroll">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">Average</th>
                      <th scope="col">Readings</th>
                      <th scope="col">Lowest</th>
                      <th scope="col">Highest</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dailySummaries.map((summary) => (
                      <tr key={summary.date}>
                        <th scope="row">{formatCalendarDate(summary.date)}</th>
                        <td>{summary.average} mg/dL</td>
                        <td>{summary.count}</td>
                        <td>{summary.minimum} mg/dL</td>
                        <td>{summary.maximum} mg/dL</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </section>
  );
}
