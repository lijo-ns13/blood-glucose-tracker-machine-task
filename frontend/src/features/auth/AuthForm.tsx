import { useState, type FormEvent } from "react";
import { login, register } from "./auth.api";
import type { AuthResult } from "./types";

interface AuthFormProps {
  onAuthenticated: (result: AuthResult) => void;
}

export function AuthForm({ onAuthenticated }: AuthFormProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      const result =
        mode === "login"
          ? await login(email, password)
          : await register(name, email, password);
      onAuthenticated(result);
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "We could not authenticate you. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  function changeMode(nextMode: "login" | "register") {
    setMode(nextMode);
    setError("");
  }

  return (
    <main className="auth-shell">
      <p className="eyebrow">Sweety</p>
      <h1>Blood glucose tracker</h1>
      <p>Sign in to record readings and review your glucose trends.</p>
      <div className="auth-tabs" aria-label="Account options">
        <button
          aria-pressed={mode === "login"}
          className="secondary-button"
          onClick={() => changeMode("login")}
          type="button"
        >
          Log in
        </button>
        <button
          aria-pressed={mode === "register"}
          className="secondary-button"
          onClick={() => changeMode("register")}
          type="button"
        >
          Create account
        </button>
      </div>
      <form
        aria-label={mode === "login" ? "Log in" : "Create account"}
        onSubmit={handleSubmit}
      >
        {mode === "register" && (
          <div className="form-field">
            <label htmlFor="auth-name">Name</label>
            <input
              autoComplete="name"
              id="auth-name"
              onChange={(event) => setName(event.currentTarget.value)}
              required
              value={name}
            />
          </div>
        )}
        <div className="form-field">
          <label htmlFor="auth-email">Email</label>
          <input
            autoComplete="email"
            id="auth-email"
            onChange={(event) => setEmail(event.currentTarget.value)}
            required
            type="email"
            value={email}
          />
        </div>
        <div className="form-field">
          <label htmlFor="auth-password">Password</label>
          <input
            autoComplete={
              mode === "login" ? "current-password" : "new-password"
            }
            id="auth-password"
            minLength={mode === "register" ? 8 : undefined}
            onChange={(event) => setPassword(event.currentTarget.value)}
            required
            type="password"
            value={password}
          />
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button disabled={isSubmitting} type="submit">
          {isSubmitting
            ? "Please wait…"
            : mode === "login"
              ? "Log in"
              : "Create account"}
        </button>
      </form>
    </main>
  );
}
