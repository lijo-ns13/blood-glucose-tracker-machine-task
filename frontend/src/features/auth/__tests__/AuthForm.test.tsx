import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiRequestError } from "../../../api/client";
import { AuthForm } from "../AuthForm";
import type { AuthResult, RegistrationResult } from "../types";

const authApi = vi.hoisted(() => ({
  login: vi.fn(),
  register: vi.fn(),
}));

vi.mock("../auth.api", () => authApi);

const authResult: AuthResult = {
  user: {
    id: "user-1",
    name: "Test User",
    email: "test@example.com",
  },
  accessToken: "test-token",
};

const registrationResult: RegistrationResult = {
  user: authResult.user,
  expiresInMinutes: 5,
  resendCooldownSeconds: 60,
};

function renderAuthForm() {
  const onAuthenticated = vi.fn();
  const onRegistrationComplete = vi.fn();
  const onVerificationRequested = vi.fn();
  render(
    <AuthForm
      onAuthenticated={onAuthenticated}
      onRegistrationComplete={onRegistrationComplete}
      onVerificationRequested={onVerificationRequested}
    />,
  );
  return { onAuthenticated, onRegistrationComplete, onVerificationRequested };
}

beforeEach(() => {
  vi.clearAllMocks();
  authApi.login.mockResolvedValue(authResult);
  authApi.register.mockResolvedValue(registrationResult);
});

describe("AuthForm client-side validation", () => {
  it("shows login field errors and skips the API for empty or malformed input", async () => {
    const user = userEvent.setup();
    renderAuthForm();
    const form = screen.getByRole("form", { name: "Log in" });

    await user.click(within(form).getByRole("button", { name: "Log in" }));

    expect(await screen.findByText("Email is required.")).toBeInTheDocument();
    expect(screen.getByText("Password is required.")).toBeInTheDocument();
    expect(authApi.login).not.toHaveBeenCalled();

    await user.type(
      within(form).getByRole("textbox", { name: "Email" }),
      "not-an-email",
    );
    await user.type(within(form).getByLabelText("Password"), "password");
    await user.click(within(form).getByRole("button", { name: "Log in" }));

    expect(
      await screen.findByText("Please provide a valid email address."),
    ).toBeInTheDocument();
    expect(authApi.login).not.toHaveBeenCalled();
  });

  it("validates all registration fields before making an API request", async () => {
    const user = userEvent.setup();
    renderAuthForm();
    await user.click(screen.getByRole("button", { name: "Create account" }));
    const form = screen.getByRole("form", { name: "Create account" });

    await user.click(
      within(form).getByRole("button", { name: "Create account" }),
    );

    expect(
      await screen.findByText("Name must be at least 2 characters."),
    ).toBeInTheDocument();
    expect(screen.getByText("Email is required.")).toBeInTheDocument();
    expect(screen.getByText("Password is required.")).toBeInTheDocument();
    expect(
      screen.getByText("Please confirm your password."),
    ).toBeInTheDocument();
    expect(authApi.register).not.toHaveBeenCalled();

    await user.type(within(form).getByLabelText("Name"), "Test User");
    await user.type(
      within(form).getByRole("textbox", { name: "Email" }),
      "test@example.com",
    );
    await user.type(within(form).getByLabelText("Password"), "short");
    await user.click(
      within(form).getByRole("button", { name: "Create account" }),
    );

    expect(
      await screen.findByText("Password must be at least 8 characters."),
    ).toBeInTheDocument();
    expect(authApi.register).not.toHaveBeenCalled();
  });
});

describe("AuthForm API validation errors", () => {
  it("maps backend registration errors onto their corresponding fields", async () => {
    const user = userEvent.setup();
    authApi.register.mockRejectedValue({
      response: {
        data: {
          success: false,
          message: "Validation failed",
          errors: [
            { field: "name", message: "Name must be at least 2 characters." },
            {
              field: "email",
              message: "Please provide a valid email address.",
            },
            {
              field: "password",
              message: "Password must be at least 8 characters.",
            },
          ],
        },
      },
    });
    renderAuthForm();
    await user.click(screen.getByRole("button", { name: "Create account" }));
    const form = screen.getByRole("form", { name: "Create account" });
    await user.type(within(form).getByLabelText("Name"), "Test User");
    await user.type(
      within(form).getByRole("textbox", { name: "Email" }),
      "test@example.com",
    );
    await user.type(
      within(form).getByLabelText("Password"),
      "StrongPassword123",
    );
    await user.type(
      within(form).getByLabelText("Confirm password"),
      "StrongPassword123",
    );
    await user.click(
      within(form).getByRole("button", { name: "Create account" }),
    );

    await waitFor(() => {
      expect(
        screen.getByText("Please correct the highlighted fields."),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText("Name must be at least 2 characters."),
    ).toHaveAttribute("role", "alert");
    expect(
      screen.getByText("Please provide a valid email address."),
    ).toHaveAttribute("role", "alert");
    expect(
      screen.getByText("Password must be at least 8 characters."),
    ).toHaveAttribute("role", "alert");
    expect(authApi.register).toHaveBeenCalledTimes(1);
  });

  it("submits valid login details and forwards the authenticated session", async () => {
    const user = userEvent.setup();
    const { onAuthenticated } = renderAuthForm();
    const form = screen.getByRole("form", { name: "Log in" });
    await user.type(
      within(form).getByRole("textbox", { name: "Email" }),
      " test@example.com ",
    );
    await user.type(
      within(form).getByLabelText("Password"),
      "StrongPassword123",
    );
    await user.click(within(form).getByRole("button", { name: "Log in" }));

    await waitFor(() => {
      expect(authApi.login).toHaveBeenCalledWith(
        "test@example.com",
        "StrongPassword123",
      );
    });
    expect(onAuthenticated).toHaveBeenCalledWith(authResult);
  });

  it("sends a registration request and continues to email verification without authenticating", async () => {
    const user = userEvent.setup();
    const { onAuthenticated, onRegistrationComplete } = renderAuthForm();
    await user.click(screen.getByRole("button", { name: "Create account" }));
    const form = screen.getByRole("form", { name: "Create account" });
    await user.type(within(form).getByLabelText("Name"), "Test User");
    await user.type(
      within(form).getByRole("textbox", { name: "Email" }),
      "test@example.com",
    );
    await user.type(
      within(form).getByLabelText("Password"),
      "StrongPassword123",
    );
    await user.type(
      within(form).getByLabelText("Confirm password"),
      "StrongPassword123",
    );
    await user.click(
      within(form).getByRole("button", { name: "Create account" }),
    );

    await waitFor(() => {
      expect(onRegistrationComplete).toHaveBeenCalledWith(
        "test@example.com",
        registrationResult,
      );
    });
    expect(onAuthenticated).not.toHaveBeenCalled();
  });

  it("opens verification when the API reports an unverified login", async () => {
    const user = userEvent.setup();
    const { onAuthenticated, onVerificationRequested } = renderAuthForm();
    authApi.login.mockRejectedValue(
      new ApiRequestError("Please verify your email address.", 403, {
        code: "EMAIL_NOT_VERIFIED",
      }),
    );
    const form = screen.getByRole("form", { name: "Log in" });
    await user.type(
      within(form).getByRole("textbox", { name: "Email" }),
      "test@example.com",
    );
    await user.type(
      within(form).getByLabelText("Password"),
      "StrongPassword123",
    );
    await user.click(within(form).getByRole("button", { name: "Log in" }));

    await waitFor(() => {
      expect(onVerificationRequested).toHaveBeenCalledWith("test@example.com");
    });
    expect(onAuthenticated).not.toHaveBeenCalled();
  });
});
