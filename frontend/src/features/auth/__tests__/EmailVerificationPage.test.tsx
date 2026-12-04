import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EmailVerificationPage } from "../EmailVerificationPage";

const authApi = vi.hoisted(() => ({
  resendVerification: vi.fn(),
  verifyEmail: vi.fn(),
}));

vi.mock("../auth.api", () => authApi);

const resendDeadlineKey = "sweety.verification.resendAt";

beforeEach(() => {
  vi.clearAllMocks();
  authApi.resendVerification.mockResolvedValue({
    expiresInMinutes: 5,
    resendCooldownSeconds: 60,
  });
  authApi.verifyEmail.mockResolvedValue(undefined);
});

afterEach(() => {
  sessionStorage.clear();
});

describe("EmailVerificationPage", () => {
  it("accepts a pasted six-digit OTP and verifies the email", async () => {
    const user = userEvent.setup();
    const onVerified = vi.fn();
    render(
      <EmailVerificationPage
        initialEmail="test@example.com"
        onBackToLogin={vi.fn()}
        onVerified={onVerified}
      />,
    );

    await user.click(
      screen.getByRole("textbox", { name: "Verification code digit 1" }),
    );
    await user.paste("012345");
    await user.click(screen.getByRole("button", { name: "Verify email" }));

    await waitFor(() => {
      expect(authApi.verifyEmail).toHaveBeenCalledWith(
        "test@example.com",
        "012345",
      );
      expect(onVerified).toHaveBeenCalledWith("test@example.com");
    });
  });

  it("validates incomplete OTP input without making an API request", async () => {
    const user = userEvent.setup();
    render(
      <EmailVerificationPage
        initialEmail="test@example.com"
        onBackToLogin={vi.fn()}
        onVerified={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Verify email" }));

    expect(
      await screen.findByText(
        "Enter all six digits of your verification code.",
      ),
    ).toBeInTheDocument();
    expect(authApi.verifyEmail).not.toHaveBeenCalled();
  });

  it("resends a code and displays the server-configured expiry and cooldown", async () => {
    const user = userEvent.setup();
    authApi.resendVerification.mockResolvedValue({
      expiresInMinutes: 10,
      resendCooldownSeconds: 30,
    });
    render(
      <EmailVerificationPage
        initialEmail="test@example.com"
        onBackToLogin={vi.fn()}
        onVerified={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Resend code" }));

    await waitFor(() => {
      expect(authApi.resendVerification).toHaveBeenCalledWith(
        "test@example.com",
      );
      expect(screen.getByText(/It expires in 10 minutes/)).toBeInTheDocument();
      expect(screen.getByText(/Resend code in 30 seconds/)).toBeInTheDocument();
    });
    expect(Number(sessionStorage.getItem(resendDeadlineKey))).toBeGreaterThan(
      Date.now(),
    );
  });

  it("requests a code for a manually entered email", async () => {
    const user = userEvent.setup();
    render(
      <EmailVerificationPage onBackToLogin={vi.fn()} onVerified={vi.fn()} />,
    );

    await user.type(
      screen.getByRole("textbox", { name: "Email" }),
      "test@example.com",
    );
    await user.click(
      screen.getByRole("button", { name: "Send verification code" }),
    );

    await waitFor(() => {
      expect(authApi.resendVerification).toHaveBeenCalledWith(
        "test@example.com",
      );
    });
    expect(
      await screen.findByRole("textbox", { name: "Verification code digit 1" }),
    ).toBeInTheDocument();
  });
});
