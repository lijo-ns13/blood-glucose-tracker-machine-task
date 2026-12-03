import { apiRequest } from "../../api/client";
import type { ReadingFormValues } from "./types";

export interface Reading {
  id: string;
  date: string;
  slot: ReadingFormValues["slot"];
  value: number;
  createdAt: string;
  updatedAt: string;
}

export interface ReadingPagination {
  currentPage: number;
  limit: number;
  totalRecords: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface ReadingListResult {
  readings: Reading[];
  pagination: ReadingPagination;
}

export interface ReadingReport {
  period: "day" | "week" | "month" | "year" | "custom";
  startDate: string;
  endDate: string;
  summary: {
    totalReadings: number;
    averageValue: number | null;
    minimumValue: number | null;
    maximumValue: number | null;
  };
  readings: Reading[];
}

export function listReadings(
  token: string,
  query: string,
): Promise<ReadingListResult> {
  return apiRequest<ReadingListResult>(`/readings?${query}`, { token });
}

export function createReading(
  token: string,
  reading: ReadingFormValues,
): Promise<{ reading: Reading }> {
  return apiRequest<{ reading: Reading }>("/readings", {
    method: "POST",
    token,
    body: reading,
  });
}

export function updateReading(
  token: string,
  id: string,
  reading: ReadingFormValues,
): Promise<{ reading: Reading }> {
  return apiRequest<{ reading: Reading }>(
    `/readings/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      token,
      body: reading,
    },
  );
}

export async function getReadingReport(
  token: string,
  period: ReadingReport["period"],
  range?: { startDate: string; endDate: string },
): Promise<ReadingReport> {
  const query = new URLSearchParams({ period });
  if (range) {
    query.set("startDate", range.startDate);
    query.set("endDate", range.endDate);
  }
  const result = await apiRequest<{ report: ReadingReport }>(
    `/reports?${query.toString()}`,
    { token },
  );
  return result.report;
}
