import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthForm } from "../AuthForm";
import type { AuthResult } from "../types";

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

function renderAuthForm() {
  const onAuthenticated = vi.fn();
  render(<AuthForm onAuthenticated={onAuthenticated} />);
  return { onAuthenticated };
}

beforeEach(() => {
  vi.clearAllMocks();
  authApi.login.mockResolvedValue(authResult);
  authApi.register.mockResolvedValue(authResult);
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
});
