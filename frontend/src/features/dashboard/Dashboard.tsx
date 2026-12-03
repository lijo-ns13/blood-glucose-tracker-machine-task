import { useEffect, useState } from "react";
import { ApiRequestError } from "../../api/client";
import { ReadingForm } from "../readings/components/ReadingForm";
import type { ReadingFormValues } from "../readings/types";
import {
  createReading,
  listReadings,
  updateReading,
} from "../readings/readings.api";
import type { Reading } from "../readings/readings.api";
import type { SafeUser } from "../auth/types";
import { AnalyticsDashboard } from "../analytics/AnalyticsDashboard";

interface DashboardProps {
  token: string;
  user: SafeUser;
  onLogout: () => void;
}

interface DashboardData {
  todayReadings: Reading[];
  historyReadings: Reading[];
  historyPages: number;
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
  const [editing, setEditing] = useState<Reading | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loadResult, setLoadResult] = useState<DashboardLoadResult | null>(
    null,
  );
  const requestKey = `${historyPage}:${refreshKey}`;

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
    ])
      .then(([today, history]) => {
        if (!active) return;
        setLoadResult({
          requestKey,
          data: {
            todayReadings: today.readings,
            historyReadings: history.readings,
            historyPages: history.pagination.totalPages,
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
  }, [historyPage, onLogout, refreshKey, requestKey, token]);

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

  function goToReadingEntry() {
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

          <AnalyticsDashboard
            onGoToEntry={goToReadingEntry}
            onLogout={onLogout}
            refreshKey={refreshKey}
            token={token}
          />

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
