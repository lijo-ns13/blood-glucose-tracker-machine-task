import { apiRequest } from "../../api/client";
import type {
  AuthResult,
  RegistrationResult,
  SafeUser,
  VerificationDelivery,
} from "./types";

export function login(email: string, password: string): Promise<AuthResult> {
  return apiRequest<AuthResult>("/auth/login", {
    method: "POST",
    body: { email, password },
  });
}

export function register(
  name: string,
  email: string,
  password: string,
): Promise<RegistrationResult> {
  return apiRequest<RegistrationResult>("/auth/register", {
    method: "POST",
    body: { name, email, password },
  });
}

export async function verifyEmail(email: string, otp: string): Promise<void> {
  await apiRequest<Record<string, never>>("/auth/verify-email", {
    method: "POST",
    body: { email, otp },
  });
}

export function resendVerification(
  email: string,
): Promise<VerificationDelivery> {
  return apiRequest<VerificationDelivery>("/auth/resend-verification", {
    method: "POST",
    body: { email },
  });
}

export async function getCurrentUser(token: string): Promise<SafeUser> {
  const result = await apiRequest<{ user: SafeUser }>("/auth/me", { token });
  return result.user;
}
