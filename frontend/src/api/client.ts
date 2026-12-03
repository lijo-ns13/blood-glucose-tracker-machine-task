const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000/api/v1";

interface ApiErrorPayload {
  message?: unknown;
  code?: unknown;
  errors?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export class ApiRequestError extends Error {
  readonly response: { data: ApiErrorPayload };

  constructor(
    message: string,
    readonly status: number,
    data: ApiErrorPayload,
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.response = { data };
  }

  get code(): string | undefined {
    return typeof this.response.data.code === "string"
      ? this.response.data.code
      : undefined;
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH";
    token?: string;
    body?: unknown;
  } = {},
): Promise<T> {
  const headers = new Headers({ Accept: "application/json" });
  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }
  if (options.token) {
    headers.set("Authorization", `Bearer ${options.token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ApiRequestError(
      "The server returned an invalid response.",
      response.status,
      {},
    );
  }

  if (!response.ok) {
    const errorPayload = isRecord(payload) ? payload : {};
    throw new ApiRequestError(
      typeof errorPayload.message === "string"
        ? errorPayload.message
        : "The request could not be completed.",
      response.status,
      errorPayload,
    );
  }

  if (!isRecord(payload) || !("data" in payload)) {
    throw new ApiRequestError(
      "The server returned an invalid response.",
      response.status,
      {},
    );
  }

  return payload.data as T;
}
