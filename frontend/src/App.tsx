import { useCallback, useEffect, useState } from "react";
import { ApiRequestError } from "./api/client";
import { AuthForm } from "./features/auth/AuthForm";
import { getCurrentUser } from "./features/auth/auth.api";
import type { AuthResult, SafeUser } from "./features/auth/types";
import { Dashboard } from "./features/dashboard/Dashboard";

const TOKEN_KEY = "sweety.accessToken";

export function App() {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<SafeUser | null>(null);
  const [sessionStatus, setSessionStatus] = useState<
    "checking" | "ready" | "error"
  >(() => (localStorage.getItem(TOKEN_KEY) ? "checking" : "ready"));
  const [sessionError, setSessionError] = useState("");
  const [retryCount, setRetryCount] = useState(0);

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

  function handleAuthenticated(result: AuthResult) {
    localStorage.setItem(TOKEN_KEY, result.accessToken);
    setUser(result.user);
    setSessionStatus("checking");
    setToken(result.accessToken);
  }

  const handleLogout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
    setSessionError("");
    setSessionStatus("ready");
  }, []);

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

  return <AuthForm onAuthenticated={handleAuthenticated} />;
}
