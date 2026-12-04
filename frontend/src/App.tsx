import { useCallback, useEffect, useState } from "react";
import { ApiRequestError } from "./api/client";
import { AuthForm } from "./features/auth/AuthForm";
import { EmailVerificationPage } from "./features/auth/EmailVerificationPage";
import { getCurrentUser } from "./features/auth/auth.api";
import type {
  AuthResult,
  SafeUser,
  VerificationDelivery,
} from "./features/auth/types";
import { Dashboard } from "./features/dashboard/Dashboard";

const TOKEN_KEY = "sweety.accessToken";
const VERIFICATION_EMAIL_KEY = "sweety.verification.email";
const VERIFICATION_RESEND_DEADLINE_KEY = "sweety.verification.resendAt";
const VERIFICATION_EXPIRY_KEY = "sweety.verification.expiresInMinutes";

export function App() {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY));
  const [verificationEmail, setVerificationEmail] = useState(
    () => sessionStorage.getItem(VERIFICATION_EMAIL_KEY) ?? "",
  );
  const [verificationView, setVerificationView] = useState(
    () => window.location.hash === "#verify-email",
  );
  const [loginNotice, setLoginNotice] = useState("");
  const [loginEmail, setLoginEmail] = useState("");
  const [user, setUser] = useState<SafeUser | null>(null);
  const [sessionStatus, setSessionStatus] = useState<
    "checking" | "ready" | "error"
  >(() => (localStorage.getItem(TOKEN_KEY) ? "checking" : "ready"));
  const [sessionError, setSessionError] = useState("");
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const handleHashChange = () => {
      setVerificationView(window.location.hash === "#verify-email");
    };
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);

  useEffect(() => {
    if (!token) return;

    let active = true;

    getCurrentUser(token)
      .then((currentUser) => {
        if (active) {
          setUser(currentUser);
          setSessionError("");
          setSessionStatus("ready");
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ApiRequestError && error.status === 401) {
          localStorage.removeItem(TOKEN_KEY);
          setToken(null);
          setUser(null);
          setSessionError("");
          setSessionStatus("ready");
        } else {
          setSessionError(
            error instanceof Error
              ? error.message
              : "We could not verify your session.",
          );
          setSessionStatus("error");
        }
      });

    return () => {
      active = false;
    };
  }, [retryCount, token]);

  const clearVerificationState = useCallback(() => {
    sessionStorage.removeItem(VERIFICATION_EMAIL_KEY);
    sessionStorage.removeItem(VERIFICATION_RESEND_DEADLINE_KEY);
    sessionStorage.removeItem(VERIFICATION_EXPIRY_KEY);
    setVerificationEmail("");
    setVerificationView(false);
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.search}`,
    );
  }, []);

  function handleAuthenticated(result: AuthResult) {
    clearVerificationState();
    localStorage.setItem(TOKEN_KEY, result.accessToken);
    setUser(result.user);
    setSessionStatus("checking");
    setToken(result.accessToken);
  }

  function openVerification(email: string, preserveDelivery = false) {
    if (
      !preserveDelivery &&
      sessionStorage.getItem(VERIFICATION_EMAIL_KEY) !== email
    ) {
      sessionStorage.removeItem(VERIFICATION_RESEND_DEADLINE_KEY);
      sessionStorage.removeItem(VERIFICATION_EXPIRY_KEY);
    }
    sessionStorage.setItem(VERIFICATION_EMAIL_KEY, email);
    setVerificationEmail(email);
    setVerificationView(true);
    setLoginNotice("");
    if (window.location.hash !== "#verify-email") {
      window.location.hash = "verify-email";
    }
  }

  function handleRegistrationComplete(
    email: string,
    delivery: VerificationDelivery,
  ) {
    sessionStorage.setItem(
      VERIFICATION_RESEND_DEADLINE_KEY,
      String(Date.now() + delivery.resendCooldownSeconds * 1000),
    );
    sessionStorage.setItem(
      VERIFICATION_EXPIRY_KEY,
      String(delivery.expiresInMinutes),
    );
    openVerification(email, true);
  }

  function handleEmailVerification(verifiedEmail: string) {
    clearVerificationState();
    setLoginEmail(verifiedEmail);
    setLoginNotice("Your email is verified. Sign in to continue.");
  }

  function handleBackToLogin(email: string) {
    setLoginEmail(email || verificationEmail);
    setVerificationView(false);
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.search}`,
    );
  }

  const handleLogout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
    setSessionError("");
    setSessionStatus("ready");
    clearVerificationState();
  }, [clearVerificationState]);

  if (sessionStatus === "checking") {
    return (
      <main className="auth-shell">
        <p aria-live="polite">Checking your session…</p>
      </main>
    );
  }

  if (sessionStatus === "error" && sessionError && token) {
    return (
      <main className="auth-shell">
        <p className="eyebrow">Sweety</p>
        <h1>Unable to connect</h1>
        <p className="form-error" role="alert">
          {sessionError}
        </p>
        <button
          onClick={() => {
            setSessionStatus("checking");
            setRetryCount((count) => count + 1);
          }}
          type="button"
        >
          Try again
        </button>
        <button
          className="secondary-button"
          onClick={handleLogout}
          type="button"
        >
          Log out
        </button>
      </main>
    );
  }

  if (token && user) {
    return <Dashboard onLogout={handleLogout} token={token} user={user} />;
  }

  if (verificationView) {
    return (
      <EmailVerificationPage
        initialEmail={verificationEmail}
        onBackToLogin={handleBackToLogin}
        onVerified={handleEmailVerification}
      />
    );
  }

  return (
    <AuthForm
      initialEmail={loginEmail}
      notice={loginNotice}
      onAuthenticated={handleAuthenticated}
      onRegistrationComplete={handleRegistrationComplete}
      onVerificationRequested={openVerification}
    />
  );
}
