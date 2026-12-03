import { apiRequest } from "../../api/client";
import type { AuthResult, SafeUser } from "./types";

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
): Promise<AuthResult> {
  return apiRequest<AuthResult>("/auth/register", {
    method: "POST",
    body: { name, email, password },
  });
}

export async function getCurrentUser(token: string): Promise<SafeUser> {
  const result = await apiRequest<{ user: SafeUser }>("/auth/me", { token });
  return result.user;
}
