import { useEffect, useState } from "react";
import { ApiRequestError } from "../../api/client";
import { ReadingForm } from "../readings/components/ReadingForm";
import type { ReadingFormValues } from "../readings/types";
import {
  createReading,
  getReadingReport,
  listReadings,
  updateReading,
} from "../readings/readings.api";
import type { Reading, ReadingReport } from "../readings/readings.api";
import type { SafeUser } from "../auth/types";

interface DashboardProps {
  token: string;
  user: SafeUser;
  onLogout: () => void;
}

type ReportPeriod = ReadingReport["period"];

interface DashboardData {
  todayReadings: Reading[];
  historyReadings: Reading[];
  historyPages: number;
  report: ReadingReport;
}

interface DashboardLoadResult {
  requestKey: string;
  data?: DashboardData;
  error?: string;
}

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function displayDate(date: string): string {
  return new Date(`${date}T00:00:00.000Z`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiRequestError && error.status === 401) {
    return "Your session has expired. Please log in again.";
  }
  return error instanceof Error
    ? error.message
    : "We could not load your readings. Please try again.";
}

function GlucoseChart({ report }: { report: ReadingReport }) {
  const chartWidth = 800;
  const chartHeight = 260;
  const points = report.readings.map((reading, index) => {
    const x =
      report.readings.length < 2
        ? chartWidth / 2
        : 36 + (index / (report.readings.length - 1)) * (chartWidth - 72);
    const y =
      chartHeight - 24 - ((reading.value - 40) / 560) * (chartHeight - 52);
    return { x, y, reading };
  });
  const pointLine = points.map(({ x, y }) => `${x},${y}`).join(" ");

  if (points.length === 0) {
    return <p className="empty-state">No readings in this reporting period.</p>;
  }

  return (
    <svg
      aria-label={`Glucose readings from ${displayDate(report.startDate)} to ${displayDate(report.endDate)}`}
      className="glucose-chart"
      role="img"
      viewBox={`0 0 ${chartWidth} ${chartHeight}`}
    >
      {[0, 1, 2, 3].map((line) => {
        const y = 24 + line * 65;
        const value = 600 - line * 140;
        return (
          <g key={line}>
            <line className="chart-grid" x1="36" x2="780" y1={y} y2={y} />
            <text className="chart-label" x="0" y={y + 4}>
              {value}
            </text>
          </g>
        );
      })}
      {points.length > 1 && (
        <polyline className="chart-line" points={pointLine} />
      )}
      {points.map(({ x, y, reading }) => (
        <circle className="chart-point" cx={x} cy={y} key={reading.id} r="5">
          <title>
            {`${displayDate(reading.date)} · ${reading.slot.replaceAll("_", " ")} · ${reading.value} mg/dL`}
          </title>
        </circle>
      ))}
    </svg>
  );
}

function ReadingList({
  readings,
  onEdit,
  editable,
}: {
  readings: Reading[];
  onEdit?: (reading: Reading) => void;
  editable: boolean;
}) {
  if (readings.length === 0) {
    return <p className="empty-state">No readings recorded yet.</p>;
  }

  return (
    <ul className="reading-list">
      {readings.map((reading) => (
        <li className="reading-row" key={reading.id}>
          <div>
            <strong>{reading.value} mg/dL</strong>
            <span>{reading.slot.replaceAll("_", " ").toLowerCase()}</span>
          </div>
          <div className="reading-row-meta">
            <time dateTime={reading.date}>{displayDate(reading.date)}</time>
            {editable && onEdit && (
              <button
                className="text-button"
                onClick={() => onEdit(reading)}
                type="button"
              >
                Edit
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Dashboard({ token, user, onLogout }: DashboardProps) {
  const [historyPage, setHistoryPage] = useState(1);
  const [period, setPeriod] = useState<ReportPeriod>("day");
  const [editing, setEditing] = useState<Reading | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loadResult, setLoadResult] = useState<DashboardLoadResult | null>(
    null,
  );
  const requestKey = `${historyPage}:${period}:${refreshKey}`;

  useEffect(() => {
    let active = true;

    Promise.all([
      listReadings(
        token,
        new URLSearchParams({
          date: todayUtc(),
          page: "1",
          limit: "100",
          sortOrder: "asc",
        }).toString(),
      ),
      listReadings(
        token,
        new URLSearchParams({
          page: String(historyPage),
          limit: "10",
        }).toString(),
      ),
      getReadingReport(token, period),
    ])
      .then(([today, history, nextReport]) => {
        if (!active) return;
        setLoadResult({
          requestKey,
          data: {
            todayReadings: today.readings,
            historyReadings: history.readings,
            historyPages: history.pagination.totalPages,
            report: nextReport,
          },
        });
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ApiRequestError && error.status === 401) {
          onLogout();
          return;
        }
        setLoadResult({ requestKey, error: errorMessage(error) });
      });

    return () => {
      active = false;
    };
  }, [historyPage, onLogout, period, refreshKey, requestKey, token]);

  const loading = loadResult?.requestKey !== requestKey;
  const dashboardData = loading ? undefined : loadResult?.data;
  const loadError = loading ? "" : (loadResult?.error ?? "");

  async function handleReadingSubmit(reading: ReadingFormValues) {
    if (editing) {
      await updateReading(token, editing.id, reading);
    } else {
      await createReading(token, reading);
    }
    setEditing(null);
    setRefreshKey((current) => current + 1);
  }

  function beginEdit(reading: Reading) {
    setEditing(reading);
    document
      .getElementById("reading-entry")
      ?.scrollIntoView({ behavior: "smooth" });
  }

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <div>
          <p className="eyebrow">Sweety</p>
          <h1>Your glucose dashboard</h1>
          <p>Welcome, {user.name}</p>
        </div>
        <button
          className="secondary-button logout-button"
          onClick={onLogout}
          type="button"
        >
          Log out
        </button>
      </header>

      {loadError && (
        <div className="notice notice-error" role="alert">
          {loadError}
          <button
            className="text-button"
            onClick={() => setRefreshKey((current) => current + 1)}
            type="button"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <p aria-live="polite" className="loading-message">
          Loading your readings…
        </p>
      ) : dashboardData ? (
        <>
          <section aria-labelledby="today-heading" className="panel">
            <div className="section-heading">
              <div>
                <p className="eyebrow">{displayDate(todayUtc())}</p>
                <h2 id="today-heading">Today’s readings</h2>
              </div>
              <span className="count-badge">
                {dashboardData.todayReadings.length} / 4
              </span>
            </div>
            <ReadingList
              editable
              onEdit={beginEdit}
              readings={dashboardData.todayReadings}
            />
          </section>

          <section
            aria-labelledby="entry-heading"
            className="panel"
            id="reading-entry"
          >
            <div className="section-heading">
              <div>
                <p className="eyebrow">{editing ? "Update" : "New entry"}</p>
                <h2 id="entry-heading">
                  {editing ? "Edit today’s reading" : "Record today’s reading"}
                </h2>
              </div>
              {editing && (
                <button
                  className="text-button"
                  onClick={() => setEditing(null)}
                  type="button"
                >
                  Cancel edit
                </button>
              )}
            </div>
            {dashboardData.todayReadings.length >= 4 && !editing ? (
              <p className="notice">
                You have recorded all four readings for today. You can still
                edit an existing reading.
              </p>
            ) : (
              <ReadingForm
                key={editing?.id ?? "new-reading"}
                initialReading={
                  editing
                    ? {
                        date: editing.date,
                        slot: editing.slot,
                        value: editing.value,
                      }
                    : undefined
                }
                onSubmit={handleReadingSubmit}
              />
            )}
          </section>

          <section aria-labelledby="report-heading" className="panel">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Trends</p>
                <h2 id="report-heading">Glucose report</h2>
              </div>
              <label className="period-picker">
                <span>Reporting period</span>
                <select
                  onChange={(event) =>
                    setPeriod(event.currentTarget.value as ReportPeriod)
                  }
                  value={period}
                >
                  <option value="day">Today</option>
                  <option value="week">Last 7 days</option>
                  <option value="year">Last 12 months</option>
                </select>
              </label>
            </div>
            {dashboardData.report && (
              <>
                <p className="report-range">
                  {displayDate(dashboardData.report.startDate)} –{" "}
                  {displayDate(dashboardData.report.endDate)}
                </p>
                <div className="summary-grid">
                  <div>
                    <span>Readings</span>
                    <strong>
                      {dashboardData.report.summary.totalReadings}
                    </strong>
                  </div>
                  <div>
                    <span>Average</span>
                    <strong>
                      {dashboardData.report.summary.averageValue ?? "—"}
                      {dashboardData.report.summary.averageValue === null
                        ? ""
                        : " mg/dL"}
                    </strong>
                  </div>
                  <div>
                    <span>Lowest</span>
                    <strong>
                      {dashboardData.report.summary.minimumValue ?? "—"}
                      {dashboardData.report.summary.minimumValue === null
                        ? ""
                        : " mg/dL"}
                    </strong>
                  </div>
                  <div>
                    <span>Highest</span>
                    <strong>
                      {dashboardData.report.summary.maximumValue ?? "—"}
                      {dashboardData.report.summary.maximumValue === null
                        ? ""
                        : " mg/dL"}
                    </strong>
                  </div>
                </div>
                <GlucoseChart report={dashboardData.report} />
              </>
            )}
          </section>

          <section aria-labelledby="history-heading" className="panel">
            <div className="section-heading">
              <div>
                <p className="eyebrow">History</p>
                <h2 id="history-heading">All readings</h2>
              </div>
              <span className="count-badge">
                {dashboardData.historyPages} pages
              </span>
            </div>
            <ReadingList
              editable={false}
              readings={dashboardData.historyReadings}
            />
            <nav aria-label="Reading history pagination" className="pagination">
              <button
                className="secondary-button"
                disabled={historyPage <= 1}
                onClick={() => setHistoryPage((page) => page - 1)}
                type="button"
              >
                Previous
              </button>
              <span>
                Page {dashboardData.historyPages === 0 ? 0 : historyPage} of{" "}
                {dashboardData.historyPages}
              </span>
              <button
                className="secondary-button"
                disabled={historyPage >= dashboardData.historyPages}
                onClick={() => setHistoryPage((page) => page + 1)}
                type="button"
              >
                Next
              </button>
            </nav>
          </section>
        </>
      ) : null}
    </main>
  );
}
