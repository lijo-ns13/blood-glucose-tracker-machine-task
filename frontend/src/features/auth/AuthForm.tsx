import { useState, type FormEvent } from "react";
import { ApiRequestError } from "../../api/client";
import { login, register } from "./auth.api";
import type { AuthResult, VerificationDelivery } from "./types";

type AuthField = "name" | "email" | "password" | "confirmPassword";
type AuthFieldErrors = Partial<Record<AuthField, string>>;

interface AuthFormProps {
  onAuthenticated: (result: AuthResult) => void;
  onRegistrationComplete: (
    email: string,
    delivery: VerificationDelivery,
  ) => void;
  onVerificationRequested: (email: string) => void;
  initialEmail?: string;
  initialMode?: "login" | "register";
  notice?: string;
}

interface AuthFields {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function validateFields(
  mode: "login" | "register",
  fields: AuthFields,
): AuthFieldErrors {
  const errors: AuthFieldErrors = {};
  const email = fields.email.trim();

  if (mode === "register") {
    const name = fields.name.trim();
    if (name.length < 2) {
      errors.name = "Name must be at least 2 characters.";
    } else if (name.length > 100) {
      errors.name = "Name must not exceed 100 characters.";
    }
  }

  if (!email) {
    errors.email = "Email is required.";
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = "Please provide a valid email address.";
  }

  if (!fields.password) {
    errors.password = "Password is required.";
  } else if (mode === "register" && fields.password.length < 8) {
    errors.password = "Password must be at least 8 characters.";
  } else if (fields.password.length > 128) {
    errors.password =
      mode === "register"
        ? "Password must not exceed 128 characters."
        : "Password is too long.";
  }

  if (mode === "register") {
    if (!fields.confirmPassword) {
      errors.confirmPassword = "Please confirm your password.";
    } else if (fields.confirmPassword !== fields.password) {
      errors.confirmPassword = "Passwords do not match.";
    }
  }

  return errors;
}

function mapApiFieldErrors(error: unknown): AuthFieldErrors {
  if (!isRecord(error) || !isRecord(error.response)) {
    return {};
  }
  const data = error.response.data;
  if (!isRecord(data) || !Array.isArray(data.errors)) {
    return {};
  }

  const fieldErrors: AuthFieldErrors = {};
  for (const issue of data.errors) {
    if (
      !isRecord(issue) ||
      typeof issue.field !== "string" ||
      typeof issue.message !== "string"
    ) {
      continue;
    }

    const field = issue.field.split(".").pop();
    if (
      field === "name" ||
      field === "email" ||
      field === "password" ||
      field === "confirmPassword"
    ) {
      fieldErrors[field] = issue.message;
    }
  }
  return fieldErrors;
}

export function AuthForm({
  onAuthenticated,
  onRegistrationComplete,
  onVerificationRequested,
  initialEmail = "",
  initialMode = "login",
  notice,
}: AuthFormProps) {
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [fields, setFields] = useState<AuthFields>({
    name: "",
    email: initialEmail,
    password: "",
    confirmPassword: "",
  });
  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors>({});
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  function updateField(field: AuthField, value: string) {
    setFields((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => {
      const next = { ...current };
      delete next[field];
      return next;
    });
    setError("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const nextFieldErrors = validateFields(mode, fields);
    setFieldErrors(nextFieldErrors);
    if (Object.keys(nextFieldErrors).length > 0) {
      return;
    }

    setIsSubmitting(true);

    try {
      if (mode === "login") {
        const result = await login(fields.email.trim(), fields.password);
        onAuthenticated(result);
      } else {
        const result = await register(
          fields.name.trim(),
          fields.email.trim(),
          fields.password,
        );
        onRegistrationComplete(fields.email.trim(), result);
      }
    } catch (requestError: unknown) {
      if (
        mode === "login" &&
        requestError instanceof ApiRequestError &&
        requestError.code === "EMAIL_NOT_VERIFIED"
      ) {
        onVerificationRequested(fields.email.trim());
        return;
      }
      const apiFieldErrors = mapApiFieldErrors(requestError);
      setFieldErrors(apiFieldErrors);
      setError(
        Object.keys(apiFieldErrors).length > 0
          ? "Please correct the highlighted fields."
          : requestError instanceof Error
            ? requestError.message
            : "We could not authenticate you. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  function changeMode(nextMode: "login" | "register") {
    setMode(nextMode);
    setFieldErrors({});
    setError("");
  }

  return (
    <main className="auth-shell">
      <p className="eyebrow">Sweety</p>
      <h1>Blood glucose tracker</h1>
      <p>Sign in to record readings and review your glucose trends.</p>
      {notice && (
        <p className="success-message" role="status">
          {notice}
        </p>
      )}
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
        noValidate
        onSubmit={handleSubmit}
      >
        {mode === "register" && (
          <div className="form-field">
            <label htmlFor="auth-name">Name</label>
            <input
              autoComplete="name"
              aria-describedby={
                fieldErrors.name ? "auth-name-error" : undefined
              }
              aria-invalid={Boolean(fieldErrors.name)}
              id="auth-name"
              onChange={(event) =>
                updateField("name", event.currentTarget.value)
              }
              value={fields.name}
            />
            {fieldErrors.name && (
              <p className="field-error" id="auth-name-error" role="alert">
                {fieldErrors.name}
              </p>
            )}
          </div>
        )}
        <div className="form-field">
          <label htmlFor="auth-email">Email</label>
          <input
            autoComplete="email"
            aria-describedby={
              fieldErrors.email ? "auth-email-error" : undefined
            }
            aria-invalid={Boolean(fieldErrors.email)}
            id="auth-email"
            onChange={(event) =>
              updateField("email", event.currentTarget.value)
            }
            type="email"
            value={fields.email}
          />
          {fieldErrors.email && (
            <p className="field-error" id="auth-email-error" role="alert">
              {fieldErrors.email}
            </p>
          )}
        </div>
        <div className="form-field">
          <label htmlFor="auth-password">Password</label>
          <input
            aria-describedby={
              fieldErrors.password ? "auth-password-error" : undefined
            }
            aria-invalid={Boolean(fieldErrors.password)}
            autoComplete={
              mode === "login" ? "current-password" : "new-password"
            }
            id="auth-password"
            onChange={(event) =>
              updateField("password", event.currentTarget.value)
            }
            type="password"
            value={fields.password}
          />
          {fieldErrors.password && (
            <p className="field-error" id="auth-password-error" role="alert">
              {fieldErrors.password}
            </p>
          )}
        </div>
        {mode === "register" && (
          <div className="form-field">
            <label htmlFor="auth-confirm-password">Confirm password</label>
            <input
              aria-describedby={
                fieldErrors.confirmPassword
                  ? "auth-confirm-password-error"
                  : undefined
              }
              aria-invalid={Boolean(fieldErrors.confirmPassword)}
              autoComplete="new-password"
              id="auth-confirm-password"
              onChange={(event) =>
                updateField("confirmPassword", event.currentTarget.value)
              }
              type="password"
              value={fields.confirmPassword}
            />
            {fieldErrors.confirmPassword && (
              <p
                className="field-error"
                id="auth-confirm-password-error"
                role="alert"
              >
                {fieldErrors.confirmPassword}
              </p>
            )}
          </div>
        )}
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
