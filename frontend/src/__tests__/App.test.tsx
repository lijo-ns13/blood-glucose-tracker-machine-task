import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";

const user = { id: "user-1", name: "Test User", email: "test@example.com" };
const token = "test-access-token";

function successResponse(data: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => ({ success: true, message: "OK", data }),
  } as Response;
}

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState(null, "", window.location.pathname);
  vi.unstubAllGlobals();
});

describe("authenticated app", () => {
  it("sends new registrations to email verification without creating a session", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith("/auth/register")) {
        return successResponse({
          user,
          expiresInMinutes: 5,
          resendCooldownSeconds: 60,
        });
      }
      throw new Error(`Unexpected API request: ${String(input)}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    const userEventInstance = userEvent.setup();
    render(<App />);

    await userEventInstance.click(
      screen.getByRole("button", { name: "Create account" }),
    );
    const registrationForm = screen.getByRole("form", {
      name: "Create account",
    });
    await userEventInstance.type(
      within(registrationForm).getByLabelText("Name"),
      "Test User",
    );
    await userEventInstance.type(
      within(registrationForm).getByRole("textbox", { name: "Email" }),
      user.email,
    );
    await userEventInstance.type(
      within(registrationForm).getByLabelText("Password"),
      "StrongPassword123",
    );
    await userEventInstance.type(
      within(registrationForm).getByLabelText("Confirm password"),
      "StrongPassword123",
    );
    await userEventInstance.click(
      within(registrationForm).getByRole("button", { name: "Create account" }),
    );

    expect(
      await screen.findByRole("heading", { name: "Verify your email" }),
    ).toBeInTheDocument();
    expect(screen.getByText(user.email)).toBeInTheDocument();
    expect(localStorage.getItem("sweety.accessToken")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps the dashboard protected until login and then loads readings and reports", async () => {
    const requestHeaders: Headers[] = [];
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (init?.headers) requestHeaders.push(new Headers(init.headers));
        if (url.endsWith("/auth/login")) {
          return successResponse({ user, accessToken: token });
        }
        if (url.endsWith("/auth/me")) {
          return successResponse({ user });
        }
        if (url.endsWith("/readings") && init?.method === "POST") {
          return successResponse({
            reading: {
              id: "reading-1",
              date: new Date().toISOString().slice(0, 10),
              slot: "MORNING",
              value: 110,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          });
        }
        if (url.includes("/readings?")) {
          return successResponse({
            readings: [],
            pagination: {
              currentPage: 1,
              limit: 10,
              totalRecords: 0,
              totalPages: 0,
              hasNextPage: false,
              hasPreviousPage: false,
            },
          });
        }
        if (url.includes("/reports?period=day")) {
          return successResponse({
            report: {
              period: "day",
              startDate: new Date().toISOString().slice(0, 10),
              endDate: new Date().toISOString().slice(0, 10),
              summary: {
                totalReadings: 0,
                averageValue: null,
                minimumValue: null,
                maximumValue: null,
              },
              readings: [],
            },
          });
        }
        throw new Error(`Unexpected API request: ${url}`);
      },
    );
    vi.stubGlobal("fetch", fetchMock);
    const userEventInstance = userEvent.setup();
    render(<App />);

    expect(screen.getByRole("form", { name: "Log in" })).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Your glucose dashboard" }),
    ).toBeNull();

    const loginForm = screen.getByRole("form", { name: "Log in" });
    await userEventInstance.type(
      within(loginForm).getByRole("textbox", { name: "Email" }),
      user.email,
    );
    await userEventInstance.type(
      within(loginForm).getByLabelText("Password"),
      "StrongPassword123",
    );
    await userEventInstance.click(
      within(loginForm).getByRole("button", { name: "Log in" }),
    );

    expect(
      await screen.findByRole("heading", { name: "Your glucose dashboard" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: "Today’s readings" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "All readings" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Blood Glucose Analytics" }),
    ).toBeInTheDocument();
    await userEventInstance.selectOptions(
      screen.getByRole("combobox", { name: "Reading slot" }),
      "MORNING",
    );
    await userEventInstance.type(
      screen.getByRole("spinbutton", { name: "Glucose value (mg/dL)" }),
      "110",
    );
    await userEventInstance.click(
      screen.getByRole("button", { name: "Save reading" }),
    );

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(
          ([input, init]) =>
            String(input).endsWith("/readings") && init?.method === "POST",
        ),
      ).toBe(true);
    });
    const createRequest = fetchMock.mock.calls.find(
      ([input, init]) =>
        String(input).endsWith("/readings") && init?.method === "POST",
    );
    expect(JSON.parse(String(createRequest?.[1]?.body))).toEqual({
      date: new Date().toISOString().slice(0, 10),
      slot: "MORNING",
      value: 110,
    });
    expect(
      requestHeaders.some(
        (headers) => headers.get("Authorization") === `Bearer ${token}`,
      ),
    ).toBe(true);
  });
});
