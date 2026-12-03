import { afterEach, describe, expect, it, vi } from "vitest";
import { getReadingReport } from "../readings.api";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getReadingReport", () => {
  it("sends the selected period and inclusive range with the user's bearer token", async () => {
    const report = {
      period: "custom",
      startDate: "2020-11-01",
      endDate: "2020-11-15",
      summary: {
        totalReadings: 0,
        averageValue: null,
        minimumValue: null,
        maximumValue: null,
      },
      readings: [],
    };
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        ({
          ok: true,
          status: 200,
          json: async () => ({ success: true, data: { report } }),
        }) as Response,
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      getReadingReport("analytics-token", "custom", {
        startDate: "2020-11-01",
        endDate: "2020-11-15",
      }),
    ).resolves.toEqual(report);

    const [requestUrl, requestInit] = fetchMock.mock.calls[0] ?? [];
    expect(requestUrl).toBe(
      "http://localhost:3000/api/v1/reports?period=custom&startDate=2020-11-01&endDate=2020-11-15",
    );
    expect(new Headers(requestInit?.headers).get("Authorization")).toBe(
      "Bearer analytics-token",
    );
  });
});
