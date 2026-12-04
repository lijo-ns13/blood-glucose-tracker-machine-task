import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
} from "react";
import { resendVerification, verifyEmail } from "./auth.api";

const RESEND_DEADLINE_KEY = "sweety.verification.resendAt";
const EXPIRY_MINUTES_KEY = "sweety.verification.expiresInMinutes";
const VERIFICATION_EMAIL_KEY = "sweety.verification.email";

interface EmailVerificationPageProps {
  initialEmail?: string;
  onVerified: (email: string) => void;
  onBackToLogin: (email: string) => void;
}

function getStoredNumber(key: string, fallback: number): number {
  const value = Number(sessionStorage.getItem(key));
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function getInitialResendSeconds(): number {
  const deadline = Number(sessionStorage.getItem(RESEND_DEADLINE_KEY));
  return Number.isFinite(deadline)
    ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
    : 0;
}

function emptyCode(): string[] {
  return Array.from({ length: 6 }, () => "");
}

export function EmailVerificationPage({
  initialEmail = "",
  onVerified,
  onBackToLogin,
}: EmailVerificationPageProps) {
  const [email, setEmail] = useState(initialEmail);
  const [isCodeRequested, setIsCodeRequested] = useState(Boolean(initialEmail));
  const [code, setCode] = useState(emptyCode);
  const [resendSeconds, setResendSeconds] = useState(getInitialResendSeconds);
  const [expiryMinutes, setExpiryMinutes] = useState(() =>
    getStoredNumber(EXPIRY_MINUTES_KEY, 5),
  );
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const codeInputs = useRef<Array<HTMLInputElement | null>>([]);
  const isCountingDown = resendSeconds > 0;

  useEffect(() => {
    if (!isCountingDown) return;
    const timer = window.setInterval(() => {
      setResendSeconds((remaining) => Math.max(0, remaining - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isCountingDown]);

  async function sendCode(targetEmail: string) {
    setError("");
    setNotice("");
    setIsSubmitting(true);
    try {
      const delivery = await resendVerification(targetEmail);
      setEmail(targetEmail);
      setIsCodeRequested(true);
      sessionStorage.setItem(VERIFICATION_EMAIL_KEY, targetEmail);
      setExpiryMinutes(delivery.expiresInMinutes);
      sessionStorage.setItem(
        EXPIRY_MINUTES_KEY,
        String(delivery.expiresInMinutes),
      );
      sessionStorage.setItem(
        RESEND_DEADLINE_KEY,
        String(Date.now() + delivery.resendCooldownSeconds * 1000),
      );
      setResendSeconds(delivery.resendCooldownSeconds);
      setCode(emptyCode());
      setNotice(
        "If an unverified account exists for this email, a verification code will be sent.",
      );
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "We could not request a verification code.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    const otp = code.join("");
    if (!/^\d{6}$/.test(otp)) {
      setError("Enter all six digits of your verification code.");
      return;
    }

    setIsSubmitting(true);
    try {
      await verifyEmail(email, otp);
      onVerified(email);
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "We could not verify your email. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  function updateDigit(index: number, value: string) {
    const digits = value.replace(/\D/g, "").slice(0, 6);
    setCode((current) => {
      const next = [...current];
      if (digits.length > 1) {
        digits.split("").forEach((digit, offset) => {
          if (index + offset < next.length) next[index + offset] = digit;
        });
      } else {
        next[index] = digits;
      }
      return next;
    });
    if (digits.length > 1) {
      codeInputs.current[Math.min(index + digits.length, 5)]?.focus();
    } else if (digits && index < 5) {
      codeInputs.current[index + 1]?.focus();
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    const digits = event.clipboardData
      .getData("text")
      .replace(/\D/g, "")
      .slice(0, 6);
    if (!digits) return;
    event.preventDefault();
    setCode(digits.split("").concat(Array(6).fill("")).slice(0, 6));
    codeInputs.current[Math.min(digits.length, 5)]?.focus();
  }

  return (
    <main className="auth-shell verification-shell">
      <p className="eyebrow">Sweety</p>
      <h1>Verify your email</h1>
      <p>
        Confirm your email address to secure your account and start tracking
        readings.
      </p>
      {email && isCodeRequested ? (
        <p className="verification-address">
          Verification email for <strong>{email}</strong>
        </p>
      ) : (
        <form
          aria-label="Request verification code"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
              setError("Please provide a valid email address.");
              return;
            }
            void sendCode(email.trim());
          }}
        >
          <div className="form-field">
            <label htmlFor="verification-email">Email</label>
            <input
              autoComplete="email"
              id="verification-email"
              onChange={(event) => setEmail(event.currentTarget.value)}
              type="email"
              value={email}
            />
          </div>
          <button disabled={isSubmitting} type="submit">
            {isSubmitting ? "Please wait…" : "Send verification code"}
          </button>
        </form>
      )}
      {email && isCodeRequested && (
        <form aria-label="Verify email" noValidate onSubmit={handleVerify}>
          <p className="verification-help">
            Enter the six-digit code from your email. It expires in{" "}
            {expiryMinutes} {expiryMinutes === 1 ? "minute" : "minutes"}.
          </p>
          <div
            className="otp-inputs"
            aria-label="Six-digit verification code"
            role="group"
          >
            {code.map((digit, index) => (
              <input
                key={index}
                aria-label={`Verification code digit ${index + 1}`}
                autoComplete={index === 0 ? "one-time-code" : "off"}
                disabled={isSubmitting}
                inputMode="numeric"
                maxLength={6}
                onChange={(event) =>
                  updateDigit(index, event.currentTarget.value)
                }
                onPaste={handlePaste}
                ref={(element) => {
                  codeInputs.current[index] = element;
                }}
                value={digit}
              />
            ))}
          </div>
          <button disabled={isSubmitting} type="submit">
            {isSubmitting ? "Verifying…" : "Verify email"}
          </button>
        </form>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="success-message" role="status">
          {notice}
        </p>
      )}
      {email && isCodeRequested && (
        <div className="verification-actions">
          {resendSeconds > 0 ? (
            <p aria-live="polite">
              Resend code in {resendSeconds}{" "}
              {resendSeconds === 1 ? "second" : "seconds"}.
            </p>
          ) : (
            <button
              className="secondary-button"
              disabled={isSubmitting}
              onClick={() => void sendCode(email)}
              type="button"
            >
              Resend code
            </button>
          )}
        </div>
      )}
      <button
        className="secondary-button verification-back"
        onClick={() => onBackToLogin(email)}
        type="button"
      >
        Back to sign in
      </button>
    </main>
  );
}
